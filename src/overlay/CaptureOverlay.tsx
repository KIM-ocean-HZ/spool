import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CalendarRange, Coffee, Forward, Lock, Pin, RotateCcw, RotateCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { Block } from '@/lib/db/blocks';
// 🚨 Not @/lib/db — this process never opens SQLite (DESIGN_CAPTURE_HELPER_PROCESS §3.3).
// These proxy to the main window's one connection; see src/overlay/db.ts.
import { imageLinesAsText, withImageCaption } from '@/lib/blocks/imageLines';
import { MarkdownContent } from '@/lib/blocks/MarkdownContent';
import { cardPreview } from '@/lib/capture/limits';
import {
  carryImages,
  setImageCaption,
  createBlock,
  deleteBlock,
  listAllThreads,
  listWorkspaces,
  togglePin as togglePinDb,
  updateBlockAnnotation,
} from './db';
import {
  DISARM_DISMISS_COMMAND,
  FIX_CARD_COMMAND,
  HIDE_OVERLAY_COMMAND,
  OVERLAY_ACTION_EVENT,
  OVERLAY_BREAK_EVENT,
  OVERLAY_REVIEW_EVENT,
  OVERLAY_DISMISS_EVENT,
  OVERLAY_LANGUAGE_EVENT,
  OVERLAY_SCHEME_EVENT,
  OVERLAY_THEME_EVENT,
  OVERLAY_NOTICE_EVENT,
  OVERLAY_SHOT_EVENT,
  OVERLAY_SHOW_EVENT,
  OVERLAY_SOURCE_UPDATE_EVENT,
  OVERLAY_UNDO_EVENT,
  RESIZE_OVERLAY_COMMAND,
  type CaptureOverlayPayload,
  type OverlayAction,
  type OverlayBreak,
  type OverlayReview,
  type OverlayNotice,
  type OverlayShotUpdate,
  type OverlaySourceUpdate,
  type OverlayUndoPayload,
} from '@/lib/capture/overlayProtocol';
import type { Thread } from '@/lib/db/threads';
import type { Workspace } from '@/lib/db/workspaces';
import { copyIdAfterEdit } from '@/lib/capture/noteCopy';
import { isImeComposing } from '@/lib/utils/ime';
import { noteBoxUndo } from '@/lib/capture/noteBoxUndo';
import { useAppliedTheme } from '@/hooks/useTheme';
import { useAppliedColorScheme } from '@/hooks/useColorScheme';
import { colorSchemeOrDefault } from '@/lib/colorScheme';
import { themeOrDefault } from '@/lib/theme';
import { useSettingsStore } from '@/stores/settingsStore';
import { t, useQuote, useT } from '@/lib/i18n';
import { IS_MAC } from '@/lib/platform';

// Note-first (2026-07-31, DESIGN_CAPTURE_NOTE_FIRST): the toast opens with the note
// editor visible and focused — capture invites a thought, typing is zero-friction.
// Enter commits (Shift+Enter = newline), click-outside keeps a non-empty draft and
// skips the note otherwise, Esc discards. The dwell below only applies while the
// note box is EMPTY and untouched; any typed text keeps the toast up.
const TOAST_AUTO_DISMISS_MS = 8000;
const NOTICE_AUTO_DISMISS_MS = 2200;
// v2.9 §9.13: undo/redo confirmation dwell — short, paused on hover so the user can click 重做.
const UNDO_AUTO_DISMISS_MS = 2500;
// 休息提醒 (2026-08-22). Much longer than the others, and the two directions are both real:
// under about half a minute a person typing in another application never looks at the corner
// in time, and the reminder is spent for nothing. Much over a minute and an always-on-top card
// stops being a message and becomes furniture on someone's screen. ⚠️ Timing out is treated
// exactly like ✕ — the streak was already zeroed when it fired, so nothing re-prompts. Saying
// it once is the 「quiet」 rule; a health card that keeps coming back is one people learn to
// close without reading, which is worth less than not sending it.
const BREAK_AUTO_DISMISS_MS = 60_000;
// P10-4 「周回顾更新了」: as long as a capture card stays — a few seconds, as the 任务书 asks — and,
// like every card here, held while the pointer is on it.
const REVIEW_AUTO_DISMISS_MS = TOAST_AUTO_DISMISS_MS;

const UNDO_OP_LABEL: Record<OverlayUndoPayload['op'], string> = {
  capture: '捕捉',
  create: '你写的那句话',
  merge: '合并',
  delete: '删除',
  highlight: '高亮@inline',
  thread_delete: '删除项目',
  thread_delete_many: '删除项目@many',
  workspace_delete: '删除工作区',
  workspace_archive: '归档工作区',
  review_action: '周回顾中的一步',
  forward: '复制',
  ref_remove: '移除引用',
  move: '移动',
  split: '拆分项目',
  empty: '',
};
// Window width must match Rust's OVERLAY_WIDTH (capture.rs). Heights are now
// driven by ResizeObserver to match the toast's actual rendered height — fixes a
// dogfooding bug where long attribution lines wrapped past the fixed 100px and
// clipped the toast's bottom rounded corner. The picker dropdown extends outside
// the toast's flow (absolute-positioned), so its open state needs an extra
// allowance the observer can't see.
const PICKER_DROPDOWN_ALLOWANCE = 300;
// Tiny extra so the box-shadow isn't clipped by the bottom edge of the window.
const SHADOW_ALLOWANCE = 8;
// 长按卡的正文框跟着字长高，到这么高为止（约 11 行），再多就在框里滚
// （Ocean 2026-10-02「捕捉文字的显示区域有点小了，扩大」）。空着的时候照旧是 3 行。
const BODY_MAX_HEIGHT_PX = 240;

const hideOverlay = (): void => {
  void invoke(HIDE_OVERLAY_COMMAND).catch((e) => {
    console.warn('hide_capture_overlay failed', e);
  });
};

const resizeOverlay = (height: number): void => {
  void invoke(RESIZE_OVERLAY_COMMAND, { height }).catch((e) => {
    console.warn('resize_capture_overlay failed', e);
  });
};

// P3-3: click-outside and the global ⌘Z live in the main process, so it has to hear the switch.
const sendCardFixed = (fixed: boolean): void => {
  void invoke(FIX_CARD_COMMAND, { fixed }).catch((e) => {
    console.warn('set_capture_card_fixed failed', e);
  });
};

const emitAction = (action: OverlayAction): void => {
  void emit(OVERLAY_ACTION_EVENT, action).catch((e) => {
    console.warn('overlay:action emit failed', e);
  });
};

// Drag the toast by its body so it can be moved off content it's covering. Disarms the
// click-outside dismiss watch first (the frame is about to go stale — see capture.rs).
const startToastDrag = (e: ReactMouseEvent): void => {
  if (e.button !== 0) return;
  void invoke(DISARM_DISMISS_COMMAND).catch(() => {});
  void getCurrentWindow()
    .startDragging()
    .catch((err) => console.warn('[overlay] toast drag failed', err));
};

// Discriminated content state. Toast (successful capture) and notice (failure) are
// mutually exclusive: only one ever shows at a time. Using a single state field
// makes the "replace previous content" semantics atomic.
type OverlayContent =
  // P32 任务 10: `problem` = the screenshot this card was waiting for is not coming, and why.
  | { kind: 'toast'; data: CaptureOverlayPayload; problem?: string }
  | { kind: 'notice'; data: OverlayNotice }
  | { kind: 'undo'; data: OverlayUndoPayload }
  | { kind: 'break'; data: OverlayBreak }
  | { kind: 'review'; data: OverlayReview }
  | null;

const noticeText = (n: OverlayNotice): string => {
  // Each platform names its built-in gesture — double-tap ⌥ on macOS, double-tap Ctrl on
  // Windows — the same one this notice just came from. (A user who rebound capture to a chord
  // instead sees "double-tap" wording that is one step off, the same as on macOS; the helper
  // process does not read settings.json, so it cannot know which they used.)
  if (n.kind === 'empty')
    return IS_MAC
      ? t('剪贴板是空的——请先按 ⌘C 复制内容，再连按两下 ⌥')
      : t('剪贴板是空的——请先按 Ctrl+C 复制内容，再连按两下 Ctrl');
  if (n.kind === 'no-target') return t('尚未设置捕捉目标——请打开 Spool，在任意项目顶部点击「捕捉到此」');
  return n.msg ?? t('捕捉失败');
};

export default function CaptureOverlay() {
  const tr = useT();
  const q = useQuote();
  // 情人节限定版 (2026-08-19) — the toast is a separate window with its own bundle, so it applies
  // the theme onto its own root. WHERE the theme comes from is the effect further down, not
  // this call: it is pushed in from Rust with every show, exactly like the language.
  // ⚠️⚠️ It was written the other way round first — `useAppliedTheme()` alone, on the belief
  // that this window "reads the same settings.json and re-reads on the `settings:changed`
  // broadcast". **Neither half of that is true here**, and the result shipped as a 经典 toast
  // in a 情人节 build (Ocean 2026-08-19: 「捕捉浮窗仍然是classic的ui啊」). Since 2026-08-01 this
  // is a separate PROCESS, so that broadcast never arrives; and capabilities/overlay.json grants
  // no `store:` permission, so the store's load() cannot read the file even when something does
  // call it. The store therefore sat on its default — 经典 — forever.
  // ⚠️ It needs this to be right for a reason the main window does not have: the toast is drawn
  // over whatever app the user was copying from, so a cream card in a pink build would be the
  // one piece of Spool visible on someone else's screen and the one piece that did not match.
  useAppliedTheme();
  // 深浅色 (P9B-1): the setting is pushed in with every show (below), 跟随系统 is answered by this
  // window's own matchMedia — so a card that is up while the system switches follows it too.
  useAppliedColorScheme({ ready: true, rememberHint: false });
  const [content, setContent] = useState<OverlayContent>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [threadsByWs, setThreadsByWs] = useState<Record<string, Thread[]>>({});
  const [hover, setHover] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  // Note-first (2026-07-31): the note editor is part of the toast's default state —
  // `expanded` flips to true on every fresh capture (the Rust side hands the overlay
  // keyboard focus at the same moment). It only exists as state so the undo/notice
  // cards can render without the editor.
  const [expanded, setExpanded] = useState(false);
  // Local mirrors so pin/annotate writes feel instant; cross-window sync follows.
  const [pinned, setPinned] = useState(false);
  // ⭐ P3-3（2026-10-02，Ocean「捕捉窗口长期固定」）：这张卡「固定窗口」开着没有。
  // ⚠️ 每张卡单独开（Ocean 09-30）：新卡一律从 false 起，不存设置、不记住。
  const [fixed, setFixed] = useState(false);
  const [annotationDraft, setAnnotationDraft] = useState('');
  const annotationRef = useRef<HTMLTextAreaElement>(null);
  // ⭐⭐ 长按 ⌥ 那一路（2026-08-27，Ocean）：正文是空的，人直接在这儿写。
  // ⚠️ 和捕捉那一路最大的不同：**这时候库里还没有这一块**（`blockId` 是空串）。
  // 所以这条路上的每一处「写库」都要先问一句 isNote —— 往一个不存在的 id 上写批注，
  // SQLite 不会报错，它只是一行都不更新。
  const [bodyDraft, setBodyDraft] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** 长按那一路还没存下去的那一条。⚠️⚠️ 和 `pendingNoteRef` 同一个理由，而且更要紧：
   *  「卡片没了」有好几条路（Esc、×、点外面、自己超时），每一条都得能把人写的字带走。
   *  ⛔ 别指望在每一条路上各写一遍 —— 那正是批注当初丢字的原因（见 pendingNoteRef 上面）。 */
  const pendingBodyRef = useRef<{
    threadId: string;
    body: string;
    note: string;
    pinned: boolean;
    /** P3-4：正文还是刚复制的那段字 ⇒ 主窗那边记着它的来源的号；全删过就是 null。 */
    copyId: string | null;
  } | null>(null);
  // Latest pending note, mirrored to a ref so a dismiss path can flush it. A toast note
  // only committed on the textarea's onBlur — but clicking outside (the documented
  // "点击外部保存"), Esc, and × all unmount the textarea via setContent(null), and React
  // never fires onBlur on unmount, so the note was silently lost. flushPendingNote reads
  // this ref (never a stale closure) and is called on every dismiss path + onBlur.
  const pendingNoteRef = useRef<{ blockId: string; threadId: string; draft: string } | null>(null);
  // P7 验收第一轮（Ocean 2026-10-09）：卡片上那句话是**批注**；图片的注释另写，在批注框下面
  // 「+ 图片注释」点开才出来（只在捕到一张图时有）。存法和批注同一个样子：每一下按键镜像进
  // ref，每一条「卡片走了」的出口都经 flushPendingNote 存下去。
  const [captionOpen, setCaptionOpen] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const pendingCaptionRef = useRef<{ blockId: string; imageId: string; caption: string } | null>(null);
  // P32 任务 10: this card's screenshot is still on its way, and nothing is stored: the main window does that,
  // from what is said here — on every way out of the card, like the two refs above, and when the project or
  // the pin changes (the picture can land any moment). null on every other card, and once the picture is here.
  const pendingShotRef = useRef<{ atMs: number; threadId: string; pinned: boolean; note: string } | null>(null);
  const closeShot = useCallback((): void => {
    const s = pendingShotRef.current;
    pendingShotRef.current = null;
    if (s) emitAction({ kind: 'late-shot', event: 'closed', ...s });
  }, []);

  // v2.8 §20.6: flush a pending toast note to the DB + main window. Stable (reads only the
  // ref + module-level fns) so the dismiss listeners can call it without a stale draft, and
  // fire-and-forget — the webview stays alive when the window hides, so the write completes
  // even after the toast unmounts. No-op unless the user actually typed a note. Clears the
  // ref first so the multiple dismiss paths can't double-write.
  const flushPendingNote = useCallback((): void => {
    closeShot();
    // ⭐ 长按 ⌥ 那一路：这时候才建块。⚠️ 放在最前面，因为下面那一支要 `return`。
    const b = pendingBodyRef.current;
    pendingBodyRef.current = null;
    if (b && b.body.trim().length > 0) {
      const note = b.note.trim();
      void createBlock({
        threadId: b.threadId,
        kind: 'text',
        content: b.body.trim(),
        // ⛔ 来源留空 = pack 里的 💭 Personal，这是 Ocean 定的。
        // P3-4：正文还是复制来的那段字 ⇒ 带上 copyId，主窗存完回填来源（它在长按那一刻就查了）。
        source: null,
        annotation: note.length > 0 ? note : null,
        pinned: b.pinned,
      })
        .then((block) =>
          emitAction({
            kind: 'note-created',
            block,
            threadId: b.threadId,
            ...(b.copyId ? { copyId: b.copyId } : {}),
          }),
        )
        .catch((e) => console.error('[overlay] note save failed', e));
    }
    const c = pendingCaptionRef.current;
    pendingCaptionRef.current = null;
    if (c && c.blockId && c.caption.trim()) {
      void setImageCaption(c.blockId, c.imageId, c.caption.trim()).catch((e) =>
        console.error('[overlay] caption save failed', e),
      );
    }
    const p = pendingNoteRef.current;
    pendingNoteRef.current = null;
    if (!p) return;
    // ⛔ 长按 ⌥ 那一路：块还没建出来，⛔ 不许往空 id 上写批注（写了也是静默的无效更新）。
    // 那条路的批注跟着正文一起由 finishNote 里的 createBlock 存下去。
    if (!p.blockId) return;
    const trimmed = p.draft.trim();
    const next: string | null = trimmed.length > 0 ? trimmed : null;
    void updateBlockAnnotation(p.blockId, next)
      .then(() => emitAction({ kind: 'annotate', blockId: p.blockId, threadId: p.threadId, annotation: next }))
      .catch((e) => console.error('[overlay] annotation save failed', e));
  }, [closeShot]);

  /** 每一条「这张卡完事了」的出口都走这儿：Esc、点外面、×、完成、自己超时。
   *  ⚠️ 攒着一张休息卡的话，它顶上来接班，⛔ 这一步不许 `hideOverlay()` —— 窗口一藏，
   *  Rust 那边会把前台还回去，再弹一次就是第二次打扰。 */
  const leaveCard = useCallback((): void => {
    closeShot();
    setExpanded(false);
    setFixed(false);
    const due: OverlayContent = pendingBreakRef.current
      ? { kind: 'break', data: pendingBreakRef.current }
      : pendingReviewRef.current
        ? { kind: 'review', data: pendingReviewRef.current }
        : null;
    if (due?.kind === 'break') pendingBreakRef.current = null;
    else if (due?.kind === 'review') pendingReviewRef.current = null;
    if (due) {
      setContent(due);
      setHover(false);
      setPickerOpen(false);
      return;
    }
    setContent(null);
    hideOverlay();
    // ⚠️ After the hide, and by way of the main window: a notice put up here in the card's place would keep
    // the keyboard the card had, from someone who has just gone back to typing in their own app.
    if (pendingNoticeRef.current) emitAction({ kind: 'notice-again', notice: pendingNoticeRef.current });
    pendingNoticeRef.current = null;
  }, [closeShot]);
  // ⭐⭐ 2026-08-25（Ocean:「休息弹窗会强制关闭我正在写批注的捕捉弹窗」）—— 到点的休息**等**。
  //
  // 捕捉弹窗一出来批注框就是开着的（note-first），而休息卡以前是直接 `setContent` 顶掉它的：
  // 正在打的那半句话连同这次捕捉一起没了。⛔ 丢一次输入换一次提醒,这个交换任何时候都不成立。
  //
  // ⚠️ 也**不是丢掉**它（自动维护那条注释里的话:「a break the person earned should not
  // vanish」）：先攒在这儿,等这张卡自己走完（写完 / Esc / 点外面 / 自己超时），下面那个
  // `leaveCard` 就把它接上去 —— 窗口都不用重新弹，人也已经从那句话里出来了。
  const pendingBreakRef = useRef<OverlayBreak | null>(null);
  /** P10-4: a 「周回顾更新了」 waits the same way — behind a capture card being written, and behind a
   *  break card too (that one is about the person; the review will still be there). */
  const pendingReviewRef = useRef<OverlayReview | null>(null);
  /** P32 任务 10: a word about an earlier screenshot can come a minute after it, over a card being written
   *  on. It waits for that card too. */
  const pendingNoticeRef = useRef<OverlayNotice | null>(null);
  const breakUpRef = useRef(false);
  /** 现在这张卡是不是「人正在往里打字」的捕捉卡。⚠️ 用 ref：事件监听只挂一次,闭包里的
   *  `content` 会永远停在挂上去那一刻。 */
  const capturingRef = useRef(false);

  // ResizeObserver target — the visible card root. Used to match the OS window
  // height to the toast's actual rendered height so the rounded bottom corner
  // is always visible regardless of attribution-line wrap or expansion state.
  const cardRef = useRef<HTMLDivElement>(null);

  // The overlay runs in its own process and deliberately keeps no settings store of its
  // own: a second writer to settings.json is the same class of hazard as a second writer
  // to the database (DESIGN_CAPTURE_HELPER_PROCESS §3.3). Rust reads the user's language
  // and theme out of settings.json and pushes them with every show, so a switch in the main
  // window reaches the next toast.
  // ⚠️ Both land BEFORE the content event that makes the card appear (overlay.rs emits in that
  // order, and Tauri delivers to one window in order), and the card renders nothing until then
  // — so the first paint is already right and there is no 经典→情人节 flash to chase.
  // ⚠️ `themeOrDefault`, not the raw string: settings.json is hand-editable, and an unknown
  // name written onto <html> would match no stylesheet at all — a half-painted card floating
  // over someone else's app. Same guard the main window's settings load applies.
  useEffect(() => {
    let unlisten: Array<() => void> = [];
    let cancelled = false;
    void (async () => {
      const disposers = await Promise.all([
        listen<'zh' | 'en'>(OVERLAY_LANGUAGE_EVENT, (e) => {
          useSettingsStore.setState({ language: e.payload });
        }),
        listen<string>(OVERLAY_THEME_EVENT, (e) => {
          useSettingsStore.setState({ theme: themeOrDefault(e.payload) });
        }),
        listen<string>(OVERLAY_SCHEME_EVENT, (e) => {
          useSettingsStore.setState({ colorScheme: colorSchemeOrDefault(e.payload) });
        }),
      ]);
      if (cancelled) disposers.forEach((d) => d());
      else unlisten = disposers;
    })();
    return () => {
      cancelled = true;
      unlisten.forEach((d) => d());
    };
  }, []);

  const refresh = async (): Promise<void> => {
    try {
      const [ws, ts] = await Promise.all([listWorkspaces(), listAllThreads()]);
      setWorkspaces(ws);
      const grouped: Record<string, Thread[]> = {};
      for (const t of ts) {
        if (!grouped[t.workspaceId]) grouped[t.workspaceId] = [];
        grouped[t.workspaceId]!.push(t);
      }
      setThreadsByWs(grouped);
    } catch (e) {
      console.error('[overlay] refresh failed', e);
    }
  };

  // Listen for new capture payloads from Rust.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<CaptureOverlayPayload>(OVERLAY_SHOW_EVENT, (e) => {
        // Save a still-pending note from the previous toast before this capture replaces it
        // (rapid re-capture without dismissing would otherwise drop it).
        flushPendingNote();
        setContent({ kind: 'toast', data: e.payload });
        setHover(false);
        setPickerOpen(false);
        // Note-first: every fresh capture opens with a clean, focused note editor —
        // the previous capture's draft/pin state never bleeds into this one.
        setExpanded(true);
        setPinned(false);
        // 新卡不固定（主进程那边布防时同样清掉了）。
        setFixed(false);
        setAnnotationDraft('');
        pendingNoteRef.current = null;
        setCaptionOpen(false);
        setCaptionDraft('');
        pendingCaptionRef.current = null;
        // ⭐ P3-4：长按之前刚复制过 ⇒ 正文框里先填好那段字。⚠️ 也要先记进 ref ——
        // 一个字不改直接 Enter / 点外面，这段字照样得存得下去。
        const p = e.payload;
        const prefill = p.noteMode ? p.fullContent : '';
        setBodyDraft(prefill);
        pendingBodyRef.current = prefill
          ? { threadId: p.threadId, body: prefill, note: '', pinned: false, copyId: p.copyId ?? null }
          : null;
        pendingShotRef.current =
          p.shotAt === undefined ? null : { atMs: p.shotAt, threadId: p.threadId, pinned: false, note: '' };
        void refresh();
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Listen for failure notices (clipboard empty / no target / error). These show
  // in the overlay so the user gets feedback even when the main window is hidden.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlayNotice>(OVERLAY_NOTICE_EVENT, (e) => {
        if (e.payload.kind === 'late-shot' && capturingRef.current) {
          pendingNoticeRef.current = e.payload;
          // Rust has already sized the window for the notice (see the break listener below).
          const el = cardRef.current;
          if (el) resizeOverlay(Math.ceil(el.getBoundingClientRect().height) + SHADOW_ALLOWANCE);
          return;
        }
        // P9F F4: a notice replaces the card on screen, so what was written on it is saved
        // first — the same as a fresh capture does below. Left in the refs it would only be
        // saved by the next capture, and lost if Spool quit before one.
        flushPendingNote();
        setContent({ kind: 'notice', data: e.payload });
        setHover(false);
        setPickerOpen(false);
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // 休息提醒 (Ocean 2026-08-22) — 「跳弹窗，提示需要休息了，不跳主窗」.
  //
  // ⚠️ It arrives here rather than in the main window for the reason the criterion rewrite
  // created: since 2026-08-21 a sitting can be spent entirely in another application, so by
  // the time the hour is up the main window may be behind three others or hidden altogether.
  // The overlay is the only surface in this product that can say something over the app the
  // user is genuinely in without taking the keyboard away from it.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlayBreak>(OVERLAY_BREAK_EVENT, (e) => {
        // ⭐ 人正在这张卡上写批注 —— 攒着，等这张卡走完（leaveCard）。
        if (capturingRef.current) {
          pendingBreakRef.current = e.payload;
          // ⚠️ Rust 侧已经按休息卡的高度把这个窗口缩过了（capture.rs `send_overlay_show`
          // 每次都发 `OVERLAY_HEIGHT_COLLAPSED`）。不管它的话，批注框下半截当场被切掉。
          const el = cardRef.current;
          if (el) resizeOverlay(Math.ceil(el.getBoundingClientRect().height) + SHADOW_ALLOWANCE);
          return;
        }
        setContent({ kind: 'break', data: e.payload });
        setHover(false);
        setPickerOpen(false);
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // P10-4 (Ocean 2026-10-26 第 220 条) — 「周回顾更新了」. Shown like the break card: nothing to type
  // into, so it takes no keyboard (Rust shows it notice-class), and a click is what brings Spool up.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlayReview>(OVERLAY_REVIEW_EVENT, (e) => {
        if (capturingRef.current || breakUpRef.current) {
          pendingReviewRef.current = e.payload;
          // Rust has already sized the window for this card (see the break listener above).
          const el = cardRef.current;
          if (el) resizeOverlay(Math.ceil(el.getBoundingClientRect().height) + SHADOW_ALLOWANCE);
          return;
        }
        setContent({ kind: 'review', data: e.payload });
        setHover(false);
        setPickerOpen(false);
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // v2.9 §9.13: undo/redo confirmation pushed from the main window after a reversal.
  // Shown here so it floats over the user's current app, replacing any capture toast.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlayUndoPayload>(OVERLAY_UNDO_EVENT, (e) => {
        closeShot();
        setContent({ kind: 'undo', data: e.payload });
        setHover(false);
        setPickerOpen(false);
        setExpanded(false);
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // P32 任务 10: the picture this card was waiting for — or word that it is not coming. For a card that has
  // gone, or belongs to another capture, there is nothing to do: the main window keeps track of those.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlayShotUpdate>(OVERLAY_SHOT_EVENT, (e) => {
        const { atMs, stored, problem } = e.payload;
        const s = pendingShotRef.current;
        if (s?.atMs !== atMs) return;
        if (stored) {
          // An ordinary picture card from here on: what is written so far is that block's note.
          pendingShotRef.current = null;
          pendingNoteRef.current = s.note ? { blockId: stored.blockId, threadId: s.threadId, draft: s.note } : null;
        }
        setContent((c) =>
          c?.kind !== 'toast'
            ? c
            : stored
              ? { kind: 'toast', data: { ...c.data, ...stored, shotAt: undefined } }
              : { ...c, problem },
        );
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Listen for source backfill updates from the main window.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen<OverlaySourceUpdate>(OVERLAY_SOURCE_UPDATE_EVENT, (e) => {
        setContent((current) => {
          if (!current || current.kind !== 'toast') return current;
          if (current.data.blockId !== e.payload.blockId) return current;
          return { kind: 'toast', data: { ...current.data, source: e.payload.source } };
        });
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Auto-dismiss timer. Paused while the pointer is over the card, the picker is
  // open, or the note box has ANY text (note-first: typed thoughts never vanish on a
  // timer — Enter / click-outside / Esc finish them). An empty, untouched toast goes
  // away on its own. Notices use a slightly shorter timeout since there's nothing to
  // interact with on them.
  //
  // ⚠️ Ocean, Windows 验收 2026-08-18 #2: 「弹窗一直不消失」. The draft is the CAPTURE TOAST's
  // pause, and only a fresh capture clears it — finishing a note with Enter commits it and
  // leaves the text in state. So the first undo/notice card after any annotated capture
  // inherited a non-empty draft it does not even render, and never timed out. That also
  // stranded the global ⌘Z/Ctrl+Z this process holds while a card is up (capture.rs
  // unregisters it on hide, and the hide never came) — which is the whole of #3: the
  // shortcut recorder could not see Ctrl+Z because the OS was still handing it to us.
  useEffect(() => {
    if (!content) return;
    if (hover || pickerOpen) return;
    // ⚠️⚠️ 2026-08-27（长按 ⌥ 那一路，实机验收当场抓到的）：这里原来**只看批注框**。
    // 而长按那一路人写的是**正文框**，于是「写着写着卡片自己没了、字也没了」——
    // 那正是这一窗 ④ 在修的那种毛病，⛔ 不许在新功能里再造一个。
    if (content.kind === 'toast' && (annotationDraft.length > 0 || bodyDraft.length > 0 || captionDraft.length > 0))
      return;
    // P3-3：固定着的卡不自己走，框里有没有字都一样 —— 只有完成 / Esc / × 才走。
    if (content.kind === 'toast' && fixed) return;
    // P32 任务 10: nor does one still waiting for its picture; the count starts when it comes, or will not.
    if (content.kind === 'toast' && content.data.shotAt !== undefined && !content.problem) return;
    const ms =
      content.kind === 'notice'
        ? NOTICE_AUTO_DISMISS_MS
        : content.kind === 'undo'
          ? UNDO_AUTO_DISMISS_MS
          : content.kind === 'break'
            ? BREAK_AUTO_DISMISS_MS
            : content.kind === 'review'
              ? REVIEW_AUTO_DISMISS_MS
              : TOAST_AUTO_DISMISS_MS;
    const t = setTimeout(() => {
      leaveCard();
    }, ms);
    return () => clearTimeout(t);
  }, [content, hover, pickerOpen, annotationDraft, bodyDraft, captionDraft, fixed, leaveCard]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) setPickerOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [pickerOpen]);

  // Auto-size the OS window to the toast's actual rendered height (plus shadow +
  // optional picker-dropdown allowance). Fixes the "bottom not rounded" dogfooding
  // bug: long workspace/thread names wrapped the attribution to multiple lines and
  // pushed the toast taller than the old fixed 100px, clipping the bottom corner.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const apply = (): void => {
      const cardH = Math.ceil(el.getBoundingClientRect().height);
      const allow = (pickerOpen ? PICKER_DROPDOWN_ALLOWANCE : 0) + SHADOW_ALLOWANCE;
      resizeOverlay(cardH + allow);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [content, expanded, pickerOpen]);

  // 长按卡的正文框：跟着字长高（带进来一大段复制的字时尤其要紧），上限 BODY_MAX_HEIGHT_PX。
  // 卡片变高了，上面那个 ResizeObserver 会把窗口和「点外面收起」的框一起跟上。
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.style.height = 'auto'; // 先回到 rows={3} 的高度，scrollHeight 才量得准
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${Math.min(el.scrollHeight + border, BODY_MAX_HEIGHT_PX)}px`;
  }, [bodyDraft, content]);

  // Esc dismisses while a toast is showing. Note-first semantics: Esc is the explicit
  // "no note" exit, so the draft is DISCARDED (click-outside is the ambient exit and
  // keeps a non-empty draft — see the dismiss listener below).
  useEffect(() => {
    if (!content) return;
    const onKey = (e: KeyboardEvent): void => {
      // Esc during an IME composition (in the note editor) only cancels the
      // composition — it must not dismiss the toast mid-note.
      if (isImeComposing(e)) return;
      if (e.key === 'Escape') {
        // Esc = 放弃。⛔ 长按那一路写了一半的正文也一起放弃（卡片上就是这么写的）。
        pendingNoteRef.current = null;
        pendingBodyRef.current = null;
        pendingCaptionRef.current = null;
        if (pendingShotRef.current) pendingShotRef.current.note = ''; // 图照样存，不要的是字
        leaveCard();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [content, leaveCard]);

  // v2.9 §9.13: Rust's mouse-down tap fires this when the user clicks outside the toast
  // (resuming work). Dismiss the same way Esc / × does — let the user keep working.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void (async () => {
      const dispose = await listen(OVERLAY_DISMISS_EVENT, () => {
        flushPendingNote();
        leaveCard();
      });
      if (cancelled) dispose();
      else unlisten = dispose;
    })();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, [flushPendingNote, leaveCard]);

  // 「人正在往里打字」= 屏幕上是捕捉卡。⚠️ note-first 之下批注框一出来就是开着的,所以
  // 「卡在不在」就是「人在不在写」;没打字的那种也顶多让休息卡等它自己超时那几秒。
  capturingRef.current = content?.kind === 'toast';
  breakUpRef.current = content?.kind === 'break';

  // Note-first: focus the annotation textarea the moment the toast (re)renders with
  // the editor open. DOM focus is recorded whether or not the window is key yet, so it
  // is already in place by the time show_capture_overlay takes the foreground (see its
  // "Note-first activation" section) and typing flows straight into the note.
  // Keyed on content too: a rapid re-capture re-runs this even though `expanded`
  // never flipped back to false in between.
  useEffect(() => {
    if (!expanded) return;
    // ⭐ 长按 ⌥ 那一路：焦点先给**正文**框 —— Ocean 要的是「弹出来就能直接写」。
    // 捕捉那一路照旧先给批注框（正文是刚复制的东西，不用改）。
    const target =
      content?.kind === 'toast' && content.data.noteMode ? bodyRef.current : annotationRef.current;
    target?.focus();
  }, [expanded, content]);

  if (!content) return null;

  if (content.kind === 'break') {
    const mins = content.data.workMinutes;
    return (
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="overlay-in flex w-full items-center gap-2.5 rounded-lg border border-line-strong bg-paper px-3.5 py-2.5"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        role="status"
      >
        {/* The whole card is the button, not a 「去休息」 control beside the text: the card is
            ~360px of a person's screen and asking them to hit a small target inside it is the
            kind of friction this product spends its budget avoiding. The ✕ is the only thing
            that has to be aimed at, because it is the choice with a consequence. */}
        {/* ⛔ No hideOverlay() here, unlike every other card in this file. The main process
            puts this one away itself, at the end of raise_main_window — see the ⚠️⚠️ note
            there: hiding from this side runs the ordinary focus-restore path, whose job is
            to hand the foreground BACK to the app the user came from, against the raise that
            is happening at the same moment. The card stays up for the few ms it takes. */}
        <button
          type="button"
          onClick={() => emitAction({ kind: 'break-open' })}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <Coffee size={14} className="shrink-0 text-muted" />
          <div className="flex min-w-0 flex-col">
            <span className="font-ui text-[13px] text-ink">
              {t('已经连续专注 {n} 分钟了——起来活动一下', { n: mins })}
            </span>
            <span className="font-ui text-[11px] text-muted">
              {t('点击回到 Spool 开始休息')}
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => {
            emitAction({ kind: 'break-skip' });
            hideOverlay();
          }}
          aria-label={t('跳过这次')}
          title={t('跳过这次')}
          className="shrink-0 rounded p-1 text-muted hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  if (content.kind === 'review') {
    const r = content.data;
    return (
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="overlay-in flex w-full items-center gap-2.5 rounded-lg border border-line-strong bg-paper px-3.5 py-2.5"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        role="status"
      >
        {/* The whole card is the button, and ⛔ no hideOverlay() on the click — the break card's
            reason (above, and capture.rs raise_main_window): the main process puts it away after
            the window is up, or the ordinary hide path would hand the foreground back. */}
        <button
          type="button"
          onClick={() => emitAction({ kind: 'review-open' })}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <CalendarRange size={14} className="shrink-0 text-muted" />
          <div className="flex min-w-0 flex-col">
            <span className="font-ui text-[13px] text-ink">{t('周回顾已更新')}</span>
            <span className="font-ui text-[11px] text-muted">
              {t('{p} 个项目 · {a} 条建议操作 · 点击打开', { p: r.projects, a: r.actions })}
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => leaveCard()}
          aria-label={t('关闭')}
          title={t('关闭')}
          className="shrink-0 rounded p-1 text-muted hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  if (content.kind === 'notice') {
    return (
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="overlay-in mx-auto w-full rounded-lg border border-line-strong bg-paper px-3.5 py-2.5 font-ui text-[12px] leading-snug text-muted"
        style={{ boxShadow: 'var(--shadow-toast)' }}
      >
        {noticeText(content.data)}
      </div>
    );
  }

  if (content.kind === 'undo') {
    const u = content.data;
    const verb = u.mode === 'redone' ? tr('已重做') : tr('已撤销');
    const label = u.op === 'empty' ? tr('没有可撤销的操作') : `${verb}:${tr(UNDO_OP_LABEL[u.op])}`;
    return (
      <div
        ref={cardRef}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="overlay-in flex w-full items-center gap-2 rounded-lg border border-line-strong bg-paper px-3.5 py-2.5"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        role="status"
      >
        <RotateCcw size={13} className="shrink-0 text-muted" />
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="shrink-0 font-ui text-[13px] text-ink">{label}</span>
          {u.op !== 'empty' && u.preview && (
            <span className="min-w-0 truncate font-ui text-[12px] text-muted">
              {q(u.preview)}
            </span>
          )}
        </div>
        {u.canRedo && (
          <button
            type="button"
            onClick={() => emitAction({ kind: 'redo' })}
            title={tr('重做刚才撤销的操作')}
            className="flex shrink-0 items-center gap-1 rounded px-2 py-1 font-ui text-[11px] text-muted hover:bg-paper-2 hover:text-ink"
          >
            <RotateCw size={11} />
            <span>{tr('重做')}</span>
          </button>
        )}
      </div>
    );
  }

  const toast = content.data;
  /** ⭐ 这张卡是「长按 ⌥ 直接写」还是「双击 ⌥ 捕捉」。 */
  const isNote = toast.noteMode === true;
  /** P32 任务 10: its screenshot is not here (yet) — nothing is stored, as on the long-press card. */
  const noPicture = toast.shotAt !== undefined;
  const changeShot = (change: { threadId?: string; pinned?: boolean }): void => {
    if (!pendingShotRef.current) return;
    pendingShotRef.current = { ...pendingShotRef.current, ...change };
    emitAction({ kind: 'late-shot', event: 'changed', ...pendingShotRef.current });
  };

  // v2.9 §9.13: route through the main window's shared undo machinery. The main window
  // reverses the op, then pushes the undo-confirmation card back into this overlay
  // (replacing this toast) — so we just emit and let that replacement happen; no local
  // hide (which would flash the window closed then open again).
  const onUndo = (): void => {
    if (pendingShotRef.current) {
      // Nothing is stored: there is nothing to reverse, only a picture to call off.
      emitAction({ kind: 'late-shot', event: 'discarded', ...pendingShotRef.current });
      pendingShotRef.current = null;
      leaveCard();
      return;
    }
    emitAction({ kind: 'undo' });
  };

  // Move the just-captured block to a different (existing) thread. We delete +
  // recreate rather than UPDATE thread_id so the new block gets a fresh created_at
  // that puts it at the bottom of the target thread's feed. Pin + note the user
  // already made on this toast ride along: annotationDraft mirrors the note whether
  // it's still pending or was committed to the old block, and pendingNoteRef is
  // cleared first so no dismiss path writes to the deleted block afterwards.
  const onRedirect = async (targetThreadId: string): Promise<void> => {
    if (targetThreadId === toast.threadId) {
      setPickerOpen(false);
      return;
    }
    // ⭐ P3-2 长按那一路：块还没建，「改投」= 保存之前换目标。⛔ 不建块、不删块，也不动
    // 「当前捕捉项目」—— 只换这张卡上记着的那一个（标题跟着换），保存时 createBlock 用它。
    if (isNote || noPicture) {
      const th = Object.values(threadsByWs)
        .flat()
        .find((x) => x.id === targetThreadId);
      if (!th) return;
      const ws = workspaces.find((w) => w.id === th.workspaceId);
      setContent({
        ...content,
        data: {
          ...toast,
          threadId: th.id,
          workspaceId: th.workspaceId,
          workspaceTitle: ws?.title.trim() || tr('收件箱'),
          threadTitle: th.title.trim() || tr('无标题'),
        },
      });
      if (pendingBodyRef.current) pendingBodyRef.current = { ...pendingBodyRef.current, threadId: th.id };
      changeShot({ threadId: th.id });
      setPickerOpen(false);
      // 点下拉的那一下把光标从正文框拿走了；还回去，接着 Enter 就能存。
      (isNote ? bodyRef : annotationRef).current?.focus();
      return;
    }
    const note = annotationDraft.trim();
    const caption = captionDraft.trim();
    const captionFor = toast.image?.captionFor ?? null;
    pendingNoteRef.current = null;
    pendingCaptionRef.current = null;
    let newBlock: Block;
    try {
      await deleteBlock(toast.blockId);
      newBlock = await createBlock({
        threadId: targetThreadId,
        kind: 'text',
        // The picture's caption rides in the text (图文混排); the note stays the block's 批注.
        content: captionFor && caption ? withImageCaption(toast.fullContent, captionFor, caption) : toast.fullContent,
        source: toast.source,
        annotation: note.length > 0 ? note : null,
        pinned,
      });
      // P7-7: a captured picture goes with the card to the project it was moved to.
      await carryImages(toast.blockId, newBlock.id);
    } catch (e) {
      console.error('[overlay] redirect failed', e);
      return;
    }
    emitAction({
      kind: 'redirect',
      oldBlockId: toast.blockId,
      oldThreadId: toast.threadId,
      newBlock,
      targetThreadId,
    });
    setPickerOpen(false);
    setContent(null);
    hideOverlay();
  };

  // v2.8 §20.6: pin the just-captured block from the expanded toast. Local state
  // updates immediately so the icon feedback feels instant; DB write + cross-window
  // sync follow. togglePinDb returns the new value — we trust it over the local guess.
  const onTogglePin = async (): Promise<void> => {
    // ⭐ P3-2 长按那一路：块还没建，置顶只是记下来，保存时随 createBlock 一起写。
    // ⚠️ 以前这里照样去库里 togglePin('')（一行都不更新），而存下去的 pinned 只在正文框
    // 打字时才刷新 —— 打完字再点图钉，存进去的还是没置顶。
    if (isNote || noPicture) {
      const next = !pinned;
      setPinned(next);
      if (pendingBodyRef.current) pendingBodyRef.current = { ...pendingBodyRef.current, pinned: next };
      changeShot({ pinned: next });
      return;
    }
    const optimistic = !pinned;
    setPinned(optimistic);
    let next: boolean;
    try {
      next = await togglePinDb(toast.blockId);
    } catch (e) {
      console.error('[overlay] pin toggle failed', e);
      setPinned(!optimistic); // revert
      return;
    }
    setPinned(next);
    emitAction({
      kind: 'pin',
      blockId: toast.blockId,
      threadId: toast.threadId,
      pinned: next,
    });
  };

  const onToggleFixed = (): void => {
    const next = !fixed;
    setFixed(next);
    sendCardFixed(next);
  };

  const dismissToast = (): void => {
    flushPendingNote();
    leaveCard();
  };

  // Note-first exits. Finish (Enter / 完成): commit the draft and dismiss — the user
  // is done with this capture, focus goes back to their app (Rust side of hide).
  // Cancel (Esc): discard the draft and dismiss.

  /** 长按那一路的保存：**这时候才建块**。
   *
   *  ⚠️ 正文和批注一次写进去，来源留空（= pack 里的 💭 Personal，Ocean 要的那一类）。
   *  ⚠️ 正文空着就什么都不存 —— 弹出来又改主意按了 Esc，⛔ 不该在库里留一条空记录。
   *  ⚠️ 只写了批注没写正文也不存：一条没有正文的批注，pack 里挂不到任何东西上。 */
  const saveNote = (): void => {
    pendingNoteRef.current = null;
    // ⚠️ 走 flushPendingNote 那一条**同一个**出口，⛔ 不在这里再写一遍 createBlock：
    // 两处各写一遍，就会有一天只改了一处。正文空着的时候它自己什么都不做。
    flushPendingNote();
    leaveCard();
  };

  const finishNote = (): void => {
    if (isNote) {
      saveNote();
      return;
    }
    flushPendingNote();
    leaveCard();
  };
  const cancelNote = (): void => {
    pendingNoteRef.current = null;
    pendingBodyRef.current = null;
    pendingCaptionRef.current = null;
    if (pendingShotRef.current) pendingShotRef.current.note = '';
    setCaptionDraft('');
    setAnnotationDraft('');
    setBodyDraft('');
    leaveCard();
  };

  return (
    /* ⚠️ `capture-bloom` is a bare marker class with NO rule behind it in 经典 — the only rule
       that matches it lives under `[data-theme='valentine']` (overlay/style.css), where it lays
       one of the background painting's peonies into this card's right-hand column. Same
       construction as `rail-wash` in the main window, for the same reason: the shipped card keeps
       every class it shipped with, so 经典 cannot shift by a shade.
       ⚠️ The notice and undo strips above deliberately do not carry it — their one line of text
       runs edge to edge, which is where the flower would have to go. The measured reason is in
       overlay/style.css. */
    <div
      ref={cardRef}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="overlay-in capture-bloom relative w-full rounded-lg border border-line-strong bg-paper"
      style={{ boxShadow: 'var(--shadow-toast)' }}
    >
      {/* Top-right cluster: one-click 📌 pin (no longer bundled with the note) + × close.
          ⭐ P3-2：两种卡一模一样。图钉管的是**这一块**（不是这张卡），名字上写清楚。 */}
      <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-0.5">
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => void onTogglePin()}
          title={pinned ? tr('取消置顶这一块') : tr('置顶这一块')}
          aria-label={pinned ? tr('取消置顶这一块') : tr('置顶这一块')}
          className={`rounded p-1 transition-colors ${
            pinned ? 'text-accent' : 'text-muted/70 hover:bg-paper-2 hover:text-ink'
          }`}
        >
          <Pin size={12} className={pinned ? 'fill-current' : ''} />
        </button>
        {/* ⭐ P3-3：「固定窗口」管的是**这张卡**。⚠️ 图标不能和上面那个图钉撞（图钉管的是块）。 */}
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onToggleFixed}
          title={fixed ? tr('取消保持卡片打开') : tr('保持卡片打开：卡片不会自动关闭，点击外部也不会关闭')}
          aria-label={fixed ? tr('取消保持卡片打开') : tr('保持卡片打开')}
          aria-pressed={fixed}
          className={`rounded p-1 transition-colors ${
            fixed ? 'text-accent' : 'text-muted/70 hover:bg-paper-2 hover:text-ink'
          }`}
        >
          <Lock size={12} />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={dismissToast}
          // P9F F4 (Ocean 2026-10-11 #82 甲): × keeps what was written (dismissToast flushes
          // it first) — unlike Esc, which throws it away. The label says so.
          title={tr('保存并关闭')}
          aria-label={tr('保存并关闭')}
          className="rounded p-1 text-muted/70 hover:bg-paper-2 hover:text-ink"
        >
          <X size={11} />
        </button>
      </div>

      {/* Body — the captured content takes the lead; attribution is a quiet condensed line.
          Drag to move. The note editor below is always open (note-first). */}
      <div
        // 长按卡的正文框放在右上角那排按钮**下面**、占满整宽（Ocean 10-02「显示区域有点小了，
        // 扩大」）；双击卡那段字照旧在按钮左边，右边让出一格。
        className={`cursor-grab px-3.5 pb-2 active:cursor-grabbing ${
          isNote ? 'pt-8' : 'pt-2.5 pr-[4.5rem]'
        }`}
        onMouseDown={startToastDrag}
      >
        {/* ⭐⭐ 长按 ⌥ 那一路：这一格从「刚复制的那段字」换成**一个空的输入框**。
            ⚠️ 位置一模一样 —— Ocean 要的是「同一个浮窗」，⛔ 不是第二种卡片。
            ⚠️ `onMouseDown` 要 stopPropagation：外面那一层按下去是「拖动这张卡」，
            不拦住的话在框里点一下就变成拖窗口，光标进不去。 */}
        {isNote ? (
          <textarea
            ref={bodyRef}
            value={bodyDraft}
            onChange={(e) => {
              setBodyDraft(e.target.value);
              // ⚠️ 每一下按键都镜像进 ref —— 「卡片没了」的那几条路读的是它。
              pendingBodyRef.current = {
                threadId: toast.threadId,
                body: e.target.value,
                note: annotationDraft,
                pinned,
                // P3-4：带进来的字被全删光过 ⇒ 之后存的是人自己写的，不再带来源。
                copyId: copyIdAfterEdit(pendingBodyRef.current?.copyId ?? null, e.target.value),
              };
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (isImeComposing(e.nativeEvent)) {
                e.stopPropagation();
                return;
              }
              // ⭐ P3-1（2026-10-02，Ocean「回车可以直接完成输入而不是换行」）：和批注框一样，
              // **Enter 保存、Shift+Enter 换行**。⌘↵ 也落在这一支里（没按 Shift），照旧是保存。
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                finishNote();
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cancelNote();
              }
            }}
            placeholder={tr('写点什么…（Enter 保存，Shift+Enter 换行，Esc 丢弃）')}
            rows={3}
            spellCheck={false}
            className="w-full resize-none rounded-md border border-line bg-paper px-2 py-1.5 font-ui text-[14px] leading-snug text-ink outline-none placeholder:text-muted/70 focus:border-line-strong"
          />
        ) : noPicture ? (
          <div
            role="status"
            className="flex min-h-16 items-center justify-center rounded border border-dashed border-line-strong px-3 py-2 text-center font-ui text-[12px] leading-snug text-ink-2"
          >
            {content.problem ?? tr('图还在存，到了自动补上')}
          </div>
        ) : toast.image ? (
          // 第 1 条（Ocean 2026-10-08）：「双击 option 之后需要有图片预览，不知道存了什么图片」。
          <div className="flex items-end gap-2">
            {toast.image.thumb && (
              <img
                src={toast.image.thumb}
                alt=""
                draggable={false}
                className="max-h-28 max-w-[220px] rounded border border-line object-contain"
              />
            )}
            <span className="pb-0.5 font-ui text-[12px] text-ink-2">{toast.preview}</span>
          </div>
        ) : (
          <div className="line-clamp-2 whitespace-pre-wrap break-words font-ui text-[14px] leading-snug text-ink">
            {/* A picture line never shows as its raw code here, whatever reached the card.
                P14 插队（Ocean 2026-11-06）: drawn by the same renderer as a block — a formula, a table or
                **bold** copied from an AI chat looks here the way it will look in the project. */}
            <MarkdownContent content={cardPreview(imageLinesAsText(toast.fullContent, tr('图片')))} />
          </div>
        )}
        <div
          className="mt-1 truncate font-mono text-[10px] text-muted"
          title={`${toast.workspaceTitle} / ${toast.threadTitle}${toast.source ? ` · ${toast.source}` : ''}`}
        >
          {toast.workspaceTitle}
          <span className="text-muted/50"> / </span>
          {toast.threadTitle}
          {toast.source && <span className="text-muted/50"> · {toast.source}</span>}
        </div>
      </div>

      {/* Note editor — open and focused from the moment the toast appears (note-first).
          Enter commits + dismisses (Shift+Enter = newline); Esc discards + dismisses;
          clicking outside the toast keeps a non-empty draft. No onBlur commit: in-toast
          clicks (pin / redirect / drag) blur the textarea but must not end the capture —
          the per-keystroke ref mirror below is what the eventual dismiss path flushes. */}
      {expanded && (
        <div className="border-t border-line px-3.5 py-2.5">
          <textarea
            ref={annotationRef}
            value={annotationDraft}
            onChange={(e) => {
              setAnnotationDraft(e.target.value);
              // Mirror the draft into the ref each keystroke so a click-away / dismiss path
              // (which may not fire onBlur) can still flush it.
              pendingNoteRef.current = {
                blockId: toast.blockId,
                threadId: toast.threadId,
                draft: e.target.value,
              };
              // ⭐ 长按那一路：批注跟着正文一起存，所以也要跟着更新那一份。
              if (isNote && pendingBodyRef.current) {
                pendingBodyRef.current = { ...pendingBodyRef.current, note: e.target.value };
              }
              if (pendingShotRef.current) pendingShotRef.current.note = e.target.value;
            }}
            onKeyDown={(e) => {
              if (isImeComposing(e.nativeEvent)) {
                // Composition keys (Enter confirms, Esc cancels the IME): swallow so
                // neither the commit below nor the window-level Esc can fire mid-IME.
                e.stopPropagation();
                return;
              }
              // ⌘Z, 丙 (Ocean 2026-08-15). With text in the box this is the ordinary
              // "undo my typing" every app has, so it is handed to the textarea untouched;
              // with the box empty there is nothing here to undo, so it means the capture.
              //
              // ⚠️ Reachable only because capture.rs does NOT claim ⌘Z globally when the
              // toast takes the foreground — a global shortcut fires before the webview.
              // ⚠️ ⇧⌘Z is redo and never ends a capture.
              // ⚠️ P9F F4 (Ocean 2026-10-11 #81 甲): the long-press card has nothing captured
              // yet, so an empty box's ⌘Z there does nothing — see noteBoxUndo.
              if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
                const undo = noteBoxUndo(e.currentTarget.value.length > 0, isNote);
                if (undo === 'typing') return;
                e.preventDefault();
                if (undo === 'capture') onUndo();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                finishNote();
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation(); // the window-level Esc would double-dismiss
                cancelNote();
              }
            }}
            placeholder={tr('顺手写一句看法…（按 Enter 保存，按 Esc 跳过）')}
            rows={2}
            spellCheck={false}
            className="w-full resize-none rounded-md border border-line bg-paper-2/40 px-2 py-1.5 font-ui text-[12px] leading-[1.5] text-ink-2 placeholder:text-muted/70 outline-none focus:border-line-strong focus:bg-paper focus:text-ink"
          />
          {/* P7 验收第一轮（Ocean 2026-10-09）：图片的注释，默认收起。Enter / Esc 和批注框一样。 */}
          {!isNote &&
            toast.image?.captionFor &&
            (captionOpen ? (
              <input
                autoFocus
                value={captionDraft}
                onChange={(e) => {
                  setCaptionDraft(e.target.value);
                  pendingCaptionRef.current = {
                    blockId: toast.blockId,
                    imageId: toast.image!.captionFor!,
                    caption: e.target.value,
                  };
                }}
                onKeyDown={(e) => {
                  if (isImeComposing(e.nativeEvent)) {
                    e.stopPropagation();
                    return;
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    finishNote();
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelNote();
                  }
                }}
                placeholder={tr('图片说明（选填）')}
                spellCheck={false}
                className="mt-1.5 w-full rounded-md border border-line bg-paper-2/40 px-2 py-1 font-ui text-[12px] text-ink-2 placeholder:text-muted/70 outline-none focus:border-line-strong focus:bg-paper focus:text-ink"
              />
            ) : (
              <button
                type="button"
                onClick={() => setCaptionOpen(true)}
                className="mt-1 font-ui text-[11px] text-muted transition-colors hover:text-ink"
              >
                {tr('+ 图片说明')}
              </button>
            ))}
        </div>
      )}

      {/* Footer: ↩ undo, ⤳ redirect (dropdown), and 完成 on the right.
          ⚠️ The ⌘Z half of 丙 is advertised on the undo button's tooltip rather than in the
          note box's placeholder (Ocean 2026-08-15): at 340px a third bracketed hint wraps
          the box taller, and the placeholder disappears the moment the user starts typing —
          which is exactly when they might reach for ⌘Z. The key belongs on the button that
          already does the same thing.
          ⭐ P3-2（2026-10-02，Ocean「所有捕捉窗口需要一致」）：两种卡**同一条底栏**，按钮带名字，
          位置一样。长按那张卡左边那一格是「放弃」（= Esc 那条路），因为它还没有块可撤；
          「改投」在那张卡上是保存前换目标。「完成」从批注框下面挪到这儿，两种卡同一个位置。 */}
      <div className="flex items-center gap-1 border-t border-line bg-paper-2/30 px-2 py-1">
        {isNote ? (
          <button
            type="button"
            onClick={cancelNote}
            className="flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-ui text-[11px] text-muted hover:bg-paper hover:text-ink"
            title={tr('丢弃这条批注 · Esc')}
          >
            <Trash2 size={12} />
            <span>{tr('丢弃')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onUndo()}
            className="flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-ui text-[11px] text-muted hover:bg-paper hover:text-ink"
            title={tr('撤销此次捕捉 · ⌘Z')}
          >
            <RotateCcw size={12} />
            <span>{tr('撤销')}</span>
          </button>
        )}

        <div className="relative" ref={pickerRef}>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex shrink-0 items-center gap-1 rounded px-1.5 py-1 font-ui text-[11px] text-muted hover:bg-paper hover:text-ink"
            title={tr('改存到其他项目')}
          >
            <Forward size={12} />
            <span>{tr('转存')}</span>
          </button>
          {pickerOpen && (
            <div
              className="absolute left-0 top-full mt-1 max-h-72 w-64 overflow-y-auto rounded-md border border-line-strong bg-paper py-1"
              style={{ boxShadow: 'var(--shadow-toast)' }}
            >
              {workspaces.map((ws) => {
                const list = (threadsByWs[ws.id] ?? []).filter((t) => t.status !== 'done');
                if (list.length === 0) return null;
                return (
                  <div key={ws.id} className="py-0.5">
                    <div className="px-2.5 py-0.5 font-serif text-[11px] text-muted">
                      {ws.title || tr('无标题')}
                    </div>
                    {list.map((th) => (
                      <button
                        key={th.id}
                        onClick={() => void onRedirect(th.id)}
                        disabled={th.id === toast.threadId}
                        className={`block w-full truncate px-2.5 py-1 text-left text-xs ${
                          th.id === toast.threadId
                            ? 'cursor-default text-muted/70'
                            : 'text-ink hover:bg-paper-2'
                        }`}
                      >
                        {th.title.trim() || tr('无标题')}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()} // don't blur the textarea first
          onClick={finishNote}
          className="ml-auto rounded-md border border-accent px-2.5 py-0.5 text-[11px] text-accent hover:bg-accent/10"
        >
          {tr('完成')}
        </button>
      </div>
    </div>
  );
}
