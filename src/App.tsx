import { invoke } from '@tauri-apps/api/core';
import { PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import PackHost from '@/components/Pack/PackHost';
import WorkspacePackHost from '@/components/Pack/WorkspacePackHost';
import ArchiveWorkspaceDialog from '@/components/Sidebar/ArchiveWorkspaceDialog';
import DeleteBlockFilesDialog from '@/components/ThreadView/DeleteBlockFilesDialog';
import BreakReminder from '@/components/BreakReminder';
import CloseToTrayHint from '@/components/CloseToTrayHint';
import McpIntroCard from '@/components/McpIntroCard';
import PermissionBanner from '@/components/PermissionBanner';
import ReviewPanel from '@/components/Review/ReviewPanel';
import RightRail from '@/components/RightRail';
import SearchOverlay from '@/components/Search/SearchOverlay';
import Settings from '@/components/Settings';
import KnitDrawer from '@/components/Knit/KnitDrawer';
import Sidebar from '@/components/Sidebar';
import ProjectBoard from '@/components/ProjectBoard';
import ReviewBoard from '@/components/ReviewBoard';
import WorkspaceBoard from '@/components/WorkspaceBoard';
import { useFolderStore } from '@/stores/folderStore';
import { scheduleProtocolRefresh } from '@/lib/folders/refresh';
import NightlyRunner from '@/components/Compress/NightlyRunner';
import ThreadView from '@/components/ThreadView';
import CompleteThreadPanel from '@/components/ThreadView/CompleteThreadPanel';
import FollowUpPanel from '@/components/ThreadView/FollowUpPanel';
import ResizeHandle from '@/components/ui/ResizeHandle';
import ToastRack from '@/components/ui/Toast';
import { COLLAPSED_RAIL_BUTTON_WIDTH, MAX_RAIL_WIDTH, RAIL_DIVIDER_WIDTH, resolveLayout } from '@/lib/layout';
import {
  drainMigrationNotices,
  getFirstRunThreadId,
  retranslateTutorial,
  setSeedLanguage,
} from '@/lib/db/client';
import { releaseRefsToRetired } from '@/lib/db/blocks';
import { loadDrafts } from '@/lib/db/drafts';
import { loadStaleFile } from '@/lib/db/staleFile';
import { startDraftPrompt } from '@/stores/draftPrompt';
import { useAiUpdatesStore } from '@/stores/aiUpdatesStore';
import { useApiKeyStore } from '@/stores/apiKeyStore';
import { t } from '@/lib/i18n';
import { toast } from '@/stores/toastStore';
import { useAutoFollowUp } from '@/hooks/useAutoFollowUp';
import { useAutoStale } from '@/hooks/useAutoStale';
import { useAutoMaintain } from '@/hooks/useAutoMaintain';
import { useBreakReminder } from '@/hooks/useBreakReminder';
import { useCapture } from '@/hooks/useCapture';
import { useTargetSwitcher } from '@/hooks/useTargetSwitcher';
import { useAppliedTheme } from '@/hooks/useTheme';
import { useAppliedColorScheme } from '@/hooks/useColorScheme';
import { useAppliedBlockFont } from '@/hooks/useBlockFont';
import { useOverlayDbHost } from '@/hooks/useOverlayDbHost';
import { useSearch } from '@/hooks/useSearch';
import { selectedSearchText } from '@/lib/search/selection';
import { isImeComposing } from '@/lib/utils/ime';
import { useTrayMenu } from '@/hooks/useTrayMenu';
import { useUndo } from '@/hooks/useUndo';
import { useBlocksStore } from '@/stores/blocksStore';
import { useBreakStore } from '@/stores/breakStore';
import { useCaptureStore } from '@/stores/captureStore';
import { useEngineStore } from '@/stores/engineStore';
import { reloadOutsideWritesThrottled, watchOutsideWrites } from '@/stores/outsideWrites';
import { installCopyTex } from '@/lib/blocks/copyTex';
import { useProposalsStore } from '@/stores/proposalsStore';
import { pressFind } from '@/stores/searchStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { selectAllThreadsFlat, selectThreadById, useThreadsStore } from '@/stores/threadsStore';
import { useWorkspacesStore } from '@/stores/workspacesStore';

export default function App() {
  const loadWorkspaces = useWorkspacesStore((s) => s.load);
  const loadThreads = useThreadsStore((s) => s.loadAll);
  const wsLoading = useWorkspacesStore((s) => s.loading);
  const thLoading = useThreadsStore((s) => s.loading);
  const wsError = useWorkspacesStore((s) => s.error);
  const thError = useThreadsStore((s) => s.error);

  const activeId = useThreadsStore((s) => s.activeId);
  const captureTargetId = useThreadsStore((s) => s.captureTargetId);
  const activeThread = useThreadsStore(selectThreadById(activeId));
  const workspaces = useWorkspacesStore((s) => s.workspaces);
  const select = useThreadsStore((s) => s.select);
  const createThread = useThreadsStore((s) => s.create);
  const loadSettings = useSettingsStore((s) => s.load);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const language = useSettingsStore((s) => s.language);
  const openSettings = useSettingsStore((s) => s.openPanel);

  // DESIGN_WORKBENCH §3 — the two rails. The right one's width is driven from local state
  // during a drag and only committed to settings.json on release: the store is a file, and
  // persisting per pointer-move would be a few hundred writes per drag.
  // ⚠️ The LEFT one has no width of its own any more (Ocean 2026-08-11) — see lib/layout.ts.
  const updateSettings = useSettingsStore((s) => s.update);
  const storedRailWidth = useSettingsStore((s) => s.railWidth);
  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const railCollapsed = useSettingsStore((s) => s.railCollapsed);
  const [dragRail, setDragRail] = useState<number | null>(null);
  // The follow-up brief editor is opened from two places (the rail and the ⋯ menu), so it
  // is mounted once here and its open flag lives in engineStore — a useState in each caller
  // would be two panels, and opening one from each would stack two modals.
  const briefOpen = useEngineStore((s) => s.briefOpen);
  const setBriefOpen = useEngineStore((s) => s.setBriefOpen);
  // Same shape, same reason (DESIGN_WORKBENCH §9.4): the project board can finish a project
  // that is not the one on screen, so the "这个项目结束了" panel is mounted once here and
  // addressed by thread id.
  const pinnedView = useThreadsStore((s) => s.pinnedView);
  // WORKPLAN §9.6.2：压缩的核对桌开在中间区域。
  const completingId = useThreadsStore((s) => s.completingId);
  const completingThread = useThreadsStore(selectThreadById(completingId));
  const setCompleting = useThreadsStore((s) => s.setCompleting);

  // Re-resolve on window resize: a stored width that fit the last screen may not fit this
  // one, and the clamp is what keeps the reading column from reaching zero.
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = (): void => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const layout = resolveLayout({
    windowWidth,
    railWidth: dragRail ?? storedRailWidth,
    sidebarCollapsed,
    railCollapsed,
  });

  useCapture();
  useTargetSwitcher();
  useOverlayDbHost();
  useTrayMenu();
  useSearch();
  useUndo();
  // DESIGN_WORKBENCH §4.3 — off unless the user turned it on; the hook checks that itself.
  useAutoMaintain();
  // P9S-6: each project's 「每周自动查一次」 (off unless switched on in its follow-up editor).
  useAutoFollowUp();
  // P9V-4: each workspace's 「每月自动查一次」 过期检测 (off unless switched on in its 过期检测 tab).
  useAutoStale();
  // 情人节限定版 (2026-08-19) — writes the theme onto <html>; the capture overlay does the same
  // from its own root, off the same settings.json.
  useAppliedTheme();
  // 深浅色 (P9B-1)：设置读回来之前不动 —— 第一帧是 public/scheme-boot.js 画的，见 hook 的注释。
  useAppliedColorScheme({ ready: settingsLoaded, rememberHint: true });
  // 块的字号档位（2026-08-27）。同上：只写 <html> 上的一个属性，读它的只有 BlockItem。
  useAppliedBlockFont();
  // 休息提醒 (2026-08-19 second pass) — both appearances now; the hook's gate is the SETTING, and
  // it checks that itself. P9B-2: switched off, the clock still runs (today's focus time is kept
  // either way, Ocean 第 77 条) — it only never reminds. Mounted HERE
  // and not in the overlay on purpose — see the hook's header. What it produces goes into
  // breakStore, because the sidebar's countdown reads the same streak.
  useBreakReminder();
  const breakLockUntil = useBreakStore((s) => s.lockUntil);
  const unlockBreak = useBreakStore((s) => s.unlock);

  // Settings load FIRST, and the resolved language is handed to the db module before
  // anything opens the database (2026-07-31, HANDOFF §2.2/§2.3): on a fresh install the
  // tutorial threads are seeded once, in the language this launch starts in — and at
  // first launch settings.json does not exist yet, so that language comes from the
  // system locale. Loading workspaces is what opens the DB, hence the single sequence.
  useEffect(() => {
    void (async () => {
      await loadSettings();
      setSeedLanguage(useSettingsStore.getState().language);
      // DISCOVERED-20261111-3: is the key behind an API switch that is on still there? Asked once here
      // so every AI entry agrees with Settings from the start. Not awaited; switch off = nothing to ask.
      if (useSettingsStore.getState().apiEngineEnabled) void useApiKeyStore.getState().refresh();
      await loadWorkspaces();
      // P9S-2: citations still pointing at a block that no longer counts are released — the ones
      // this version used to hold in 「关系待审」, and any retired while the window was closed.
      await releaseRefsToRetired().catch((e) => console.warn('[refs] release sweep failed', e));
      await loadThreads();
      // Existing folder links may have migrated from projects to workspaces. Update their protocol
      // once after startup, with the usual backup and protection for sections the user edited.
      scheduleProtocolRefresh();
      // P9S-4: which projects an AI wrote into since they were last looked at (the green dot).
      void useAiUpdatesStore.getState().refresh().catch((e) => console.warn('[ai-seen] refresh failed', e));
      // P9D: text not yet in the library (drafts.json). After the DB is open — a draft whose
      // block is gone is dropped on read. Not awaited: nothing else waits on it, and a block drawn
      // before it lands picks its draft up then. Blocks left from last time get a line (P9D-3).
      void loadDrafts().then(startDraftPrompt);
      // P9V-3: last time's 过期检测 results and the monthly switches (stale.json). After the DB is open —
      // a result whose project or workspace is gone is dropped on read.
      void loadStaleFile();
      // The review queue is filled by a different process entirely (an AI client's
      // `spool --mcp`), so the count is polled, never pushed. Once at startup, and again
      // on focus below.
      void useProposalsStore.getState().refresh();
      // 拍板点 5: only a launch that created the database arms the one-time closing
      // line, so an existing library never sees it (DESIGN_FIRST_RUN §4).
      if (getFirstRunThreadId()) {
        // V2 ④ rides the same first-run gate: the reading-gesture line is onboarding, and
        // onboarding that reaches an existing library is noise (§4 拍板点 5's rule).
        await useSettingsStore
          .getState()
          .update({ firstCaptureHintPending: true, blockNavHintPending: true });
      }
    })();
  }, [loadSettings, loadWorkspaces, loadThreads]);

  // 拍板点 1: a first launch opens on the tutorial thread — the 6 blocks written for
  // exactly this moment — instead of the empty Unsorted thread that used to be the
  // first thing a stranger saw. Every later launch (and this one, once the user has
  // deleted the tutorial) falls back to the capture target as before.
  useEffect(() => {
    if (activeId) return;
    const firstRun = getFirstRunThreadId();
    const stillThere =
      firstRun !== null &&
      selectAllThreadsFlat(useThreadsStore.getState()).some((th) => th.id === firstRun);
    const next = stillThere ? firstRun : captureTargetId;
    if (next) select(next);
  }, [activeId, captureTargetId, select]);

  // Ocean 2026-08-03: the tutorial threads follow the language switch. They are database
  // rows, so retranslateTutorial only rewrites what is still exactly as seeded (see its
  // comment) — and only the main window runs it, the same single-writer rule the seed
  // itself follows. Skips the first pass: `prev === null` is this window opening, not a
  // switch.
  const prevLanguage = useRef<'zh' | 'en' | null>(null);
  useEffect(() => {
    if (!settingsLoaded) return;
    const prev = prevLanguage.current;
    prevLanguage.current = language;
    if (prev === null || prev === language) return;
    void (async () => {
      try {
        if (!(await retranslateTutorial(prev, language))) return;
        await loadThreads();
        const active = useThreadsStore.getState().activeId;
        if (active) await useBlocksStore.getState().load(active);
      } catch (e) {
        console.warn('[tutorial] re-translation failed', e);
      }
    })();
  }, [language, settingsLoaded, loadThreads]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'n' && !e.shiftKey) {
        e.preventDefault();
        const wsId = activeThread?.workspaceId ?? workspaces[0]?.id ?? null;
        if (wsId) void createThread(wsId);
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        openSettings();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === 'f') {
        // 查找 = ⌘F（2026-08-27, Ocean:「对齐其他软件」）。
        //
        // ⚠️⚠️ 这一条**只在窗口里**，⛔ 没有注册成系统级热键，而且不要改成系统级的：系统级的
        // ⌘F 会把这个键从**每一个**别的软件手里抢走（Spool 不许挤掉别的工具）。窗口没在前面
        // 时用的那个仍然是 ⌘⇧F（设置里可改，Rust 注册的那个）—— 别的软件的 ⌘F 也正是
        //「窗口在前面才算」的，所以这才是真正的对齐。
        //
        // ⭐ 划了词再按，查的就是划中的那个词。
        // P32-7：先在眼前的项目里找，再按一次才是全库（`pressFind`）。盖着对话框的时候（它们都是
        // `fixed inset-0` 那一层，全库搜索自己也是）项目不在眼前，照旧是全库。
        const went = pressFind({
          composing: isImeComposing(e),
          selected: selectedSearchText(),
          barShown: document.querySelector('[data-search-nav-bar]') !== null,
          covered: document.querySelector('.fixed.inset-0') !== null,
        });
        if (went !== 'none') e.preventDefault();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeThread, workspaces, createThread, openSettings]);

  // Once settings are in, push the saved shortcuts to Rust so a user's re-bound keys
  // take effect (§19.1). Rust registered the search default at setup(); capture has no
  // default (2026-07-07) — null here means "no capture shortcut bound". set_shortcuts
  // no-ops when the persisted pair already equals what's registered. Keyed off `loaded`
  // rather than calling load() again: the boot sequence above owns that call.
  useEffect(() => {
    if (!settingsLoaded) return;
    void (async () => {
      void useSettingsStore.getState().loadAutostart();
      // v2.7: backfill text extraction for legacy file attachments (§9.6). Runs after
      // settings load so it honours the auto-extract switch; background, never blocks UI.
      void useBlocksStore.getState().backfillExtractions();
      // v15 (DESIGN_PROJECT_FILES §5.1 ③ point 2): if the migration removed the retired
      // `url` attachments, the user hears about it exactly once. Links must not evaporate
      // silently — a toast is the cheapest honest form of "I deleted something of yours".
      for (const n of drainMigrationNotices()) {
        if (n.kind === 'url-attachments-removed') {
          toast.notice(t('本次更新移除了「添加链接」功能。你之前添加的 {n} 条链接已被删除。', { n: n.count }));
        }
      }
      const { captureShortcut, searchShortcut } = useSettingsStore.getState();
      try {
        await invoke('set_shortcuts', { capture: captureShortcut, search: searchShortcut });
      } catch (e) {
        console.warn('[shortcuts] applying persisted shortcuts failed', e);
      }
    })();
  }, [settingsLoaded]);

  // §20.13: the MCP write tools insert threads/blocks from OUTSIDE this process, so
  // the stores' in-memory state can go stale while Spool is in the background. Coming
  // back to the window is the natural "show me what changed" moment — re-read what an
  // outside write can touch (stores/outsideWrites.ts owns the list and the order),
  // throttled so rapid focus flips don't hammer SQLite.
  useEffect(() => {
    const onFocus = (): void => {
      void reloadOutsideWritesThrottled().catch((e) => console.warn('[focus] reload failed', e));
      // P9T: a CLI installed while Spool was in the background shows up without anyone pressing anything.
      void useEngineStore.getState().probeIfMissing();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // P4-2: and while the window is visible but NOT focused (side by side with the AI client,
  // the user typing over there), a cheap "did anything change" check every few seconds —
  // same reload, same throttle as the focus one.
  useEffect(() => watchOutsideWrites(), []);

  // P14 插队: a copy that covers a drawn formula carries its TeX, not KaTeX's glyphs.
  useEffect(() => installCopyTex(), []);

  // P9Y 第二轮: the sidebar marks the workspaces linked to a folder. Once the library is up (the
  // migration that makes the table runs before the projects load), and again whenever Spool comes
  // back to the front — a folder may have moved on while it was behind.
  const loadLinkedFolders = useFolderStore((s) => s.loadLinked);
  useEffect(() => {
    if (thLoading) return;
    void loadLinkedFolders();
    const look = (): void => void loadLinkedFolders();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [thLoading, loadLinkedFolders]);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__spool = {
      workspaces: useWorkspacesStore,
      threads: useThreadsStore,
      blocks: useBlocksStore,
      capture: useCaptureStore,
    };
  }, []);

  const error = wsError ?? thError;

  if (error) {
    return (
      <div
        style={{
          minHeight: '100vh',
          padding: '64px 32px 32px',
          background: '#faf7f0',
          color: '#1c1a16',
          fontFamily: 'ui-monospace, monospace',
        }}
      >
        <div style={{ fontSize: '18px', marginBottom: '12px', color: '#b3402f' }}>
          {t('数据库初始化失败')}
        </div>
        <pre
          style={{
            background: '#f3eee2',
            border: '1px solid #d6cdb3',
            borderRadius: '6px',
            padding: '12px',
            maxHeight: '50vh',
            overflow: 'auto',
            fontSize: '11px',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {error}
        </pre>
        <div style={{ marginTop: '12px', fontSize: '12px', color: '#8c8576' }}>
          {t('打开 DevTools（右键 → 检查）→ Console 查看完整堆栈信息。')}
        </div>
      </div>
    );
  }

  if (wsLoading || thLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          /* Tokens, not the literal hexes these used to be. The values are identical in 经典
             (tokens.css), so the shipped look is unchanged — but the 情人节 theme is applied by
             then, and hard-coded cream here meant a cream flash on every single launch of it.
             ⚠️ The fatal-error screen below/above keeps its literal hexes on purpose: it paints
             when the database failed to open, and it should not depend on anything. */
          background: 'var(--paper)',
          color: 'var(--ink)',
          fontFamily: 'var(--font-serif)',
          fontSize: '28px',
          fontStyle: 'italic',
        }}
      >
        <span className="pulse-dim">{t('加载中…')}</span>
      </div>
    );
  }

  return (
    <>
      <div className="paper-bg flex h-full w-full flex-col">
        <PermissionBanner />
        <McpIntroCard />
        <div className="flex min-h-0 flex-1">
          {/* DESIGN_WORKBENCH §3 — VS Code's shape, which is what Ocean asked for: two
              rails, either one draggable or collapsed, and the reading column in between
              always keeping its floor (lib/layout.ts). */}
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => void updateSettings({ sidebarCollapsed: false })}
              title={t('显示项目')}
              aria-label={t('显示项目')}
              className="flex-none self-start rounded p-1.5 text-muted transition-colors hover:bg-paper-2 hover:text-ink"
            >
              <PanelLeftOpen size={14} />
            </button>
          ) : (
            /* ⚠️ No handle on this one (Ocean 2026-08-11: 「左侧边栏改成无法拖移，只有右边栏
               可以移动，固定成最佳显示状态」). The sidebar's own `border-r` is the divider that
               used to be drawn by the handle, so the seam looks the same — it just cannot be
               grabbed. Collapsing it is untouched. */
            <div style={{ width: layout.sidebar }} className="flex-none">
              <Sidebar onCollapse={() => void updateSettings({ sidebarCollapsed: true })} />
            </div>
          )}

          {/* DESIGN_WORKBENCH §9.4 — the pinned entries are sidebar rows whose "workspace" is
              not a set of blocks (the project matrix; the run of weekly reviews), so each
              takes the centre column the way a project does. Selecting any project leaves
              whichever one was open (threadsStore.select). */}
          {/* ⛔ P9S-1（Ocean 10-23「项目名被遮住，整体页面往上移，发送框底下多出一块空白，全屏之后
              消失」）：`overflow-hidden` 仍然是滚动容器，脚本滚得动它。合着的柜子（KnitDrawer）藏在这一栏
              底边下面，给了它一段看不见的高度；跳到最后一块的 `scrollIntoView({ block: 'center' })`
              在里层滚到底还不够居中，就接着滚这一层 —— 实测 152px。`overflow-clip` 不是滚动容器，
              滚不动；`overflow-hidden` 留着给不认 `clip` 的旧 WebKit 兜底（不认就丢掉那一句）。 */}
          <main className="relative min-w-0 flex-1 overflow-hidden overflow-clip">
            {/* ⭐ R4（2026-08-22 晚）：整理面**不再抢中间区**。它现在是项目里的一个页签
                （见 ThreadView），所以这里只剩三个同级的面。
                ⛔ 原来那句「它故意盖过 pinned 视图」连同那个行为一起撤了 —— 那正是
                Ocean 撞到的死路：整理面盖住一切，关掉才回得去，而关掉就等于扔掉那一份。 */}
            {pinnedView === 'board' ? (
              <ProjectBoard />
            ) : pinnedView === 'review' ? (
              <ReviewBoard />
            ) : pinnedView === 'workspace' ? (
              <WorkspaceBoard projectRightInset={railCollapsed ? COLLAPSED_RAIL_BUTTON_WIDTH : layout.rail + RAIL_DIVIDER_WIDTH} />
            ) : (
              <ThreadView />
            )}
            {/* 织布（Ocean 2026-10-17）—— the cabinet slides up over the bottom of this column; the only
                way in is the knitting panel in the sidebar. */}
            <KnitDrawer />
          </main>

          {/* DESIGN_WORKBENCH §9.13 — **a pinned view has no right rail at all.** Ocean, twice:
              「而不是在右侧边栏中和每个项目共用，这会有歧义」 and then 「去掉项目汇总的右边栏」.
              So the rail is not merely emptied while one is open, it is not mounted — the rail
              is per-project, each pinned view holds its own controls, and the centre column
              gets the whole width. */}
          {pinnedView ? null : railCollapsed ? (
            <button
              type="button"
              onClick={() => void updateSettings({ railCollapsed: false })}
              title={t('显示 AI 面板')}
              aria-label={t('显示 AI 面板')}
              style={{ width: COLLAPSED_RAIL_BUTTON_WIDTH }}
              className="flex-none self-start rounded p-1.5 text-muted transition-colors hover:bg-paper-2 hover:text-ink"
            >
              <PanelRightOpen size={14} />
            </button>
          ) : (
            <>
              <ResizeHandle
                side="left"
                width={layout.rail}
                /* ⚠️ From the layout, not MIN_RAIL_WIDTH: the floor is the sidebar's width plus
                   a lead now (lib/layout.ts), and a handle allowed past a floor the layout
                   enforces is a handle that moves while the rail does not. */
                min={layout.railMin}
                max={MAX_RAIL_WIDTH}
                label={t('拖动调整 AI 面板大小')}
                onResize={setDragRail}
                onCommit={(w) => {
                  setDragRail(null);
                  void updateSettings({ railWidth: w });
                }}
              />
              <div style={{ width: layout.rail }} className="flex-none">
                <RightRail
                  thread={activeThread ?? null}
                  onCollapse={() => void updateSettings({ railCollapsed: true })}
                  onEditBrief={() => setBriefOpen(true)}
                />
              </div>
            </>
          )}
        </div>
      </div>
      <SearchOverlay />
      <ReviewPanel />
      {/* ⑥ 到点跑那一批（§9.6.4）。⛔ 没有 launchd、没有后台常驻 —— 见 NightlyRunner。 */}
      <NightlyRunner />
      <PackHost />
      <WorkspacePackHost />
      <ArchiveWorkspaceDialog />
      <DeleteBlockFilesDialog />
      {briefOpen && activeThread && (
        <FollowUpPanel thread={activeThread} onClose={() => setBriefOpen(false)} />
      )}
      {completingThread && (
        <CompleteThreadPanel thread={completingThread} onClose={() => setCompleting(null)} />
      )}
      <Settings />
      <CloseToTrayHint />
      {breakLockUntil !== null && (
        <BreakReminder until={breakLockUntil} onDismiss={unlockBreak} />
      )}
      <ToastRack />
    </>
  );
}
