import { invoke } from '@tauri-apps/api/core';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { open, save } from '@tauri-apps/plugin-dialog';
import { Check, Copy, FileDown, FolderDown, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import PackCopyList, { useSourceSizes } from './PackCopyList';
import { createBackdropClose } from '@/lib/utils/backdropClose';
import {
  assemble,
  blockSeqMap,
  filterBlocksForRange,
  formatPackDate,
  PACK_RANGE_KEYS,
  type CitedBlock,
  type PackImage,
  type PackRange,
} from '@/lib/pack/assemble';
import { exportErrorMessage, isFound, pickedFiles } from '@/lib/pack/exportList';
import { type FileGap, packFileGaps } from '@/lib/pack/fileGaps';
import {
  buildProjectExport,
  carriesAnything,
  exportableFiles,
  packedPictures,
  sanitizeFolderName,
} from '@/lib/pack/folder';
import { EXTRACT_CHAR_CAP, INSTRUCTION_HEADER } from '@/lib/pack/templates';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Attachment } from '@/lib/db/attachments';
import type { Block } from '@/lib/db/blocks';
import type { Thread } from '@/lib/db/threads';
import { useLanguage, useT } from '@/lib/i18n';

const RANGE_LABELS: Record<PackRange, string> = {
  all: '全部',
  pinned: '仅置顶',
  last7: '最近 7 天',
  last30: '最近 30 天',
};

const RANGE_HINTS: Record<PackRange, string> = {
  all: '打包整个项目',
  pinned: '只打包置顶的块',
  last7: '只打包最近 7 天的内容',
  last30: '只打包最近 30 天的内容',
};

interface Props {
  thread: Thread;
  blocks: Block[];
  // Every attachment in this thread, supplied by the parent so PackDialog stays a pure
  // renderer. assemble() groups them per-block and emits the "Related Files & Links"
  // section (§9.5 / §9.6).
  attachments: Attachment[];
  refTitles: Map<string, string>;
  // v2.4 (§20.13 D2): cited-block previews for blocks carrying refBlockId.
  refBlocks: Map<string, CitedBlock>;
  /** P7-8: block id → its pictures (paths of the copies on disk) for the `image:` lines. */
  images?: ReadonlyMap<string, readonly PackImage[]>;
  onClose: () => void;
}

export default function PackDialog({
  thread,
  blocks,
  attachments,
  refTitles,
  refBlocks,
  images,
  onClose,
}: Props) {
  const t = useT();
  // The pack closes with a directive telling the receiving AI which language to answer
  // in — it follows the app's own language, not a hard-coded one (2026-08-04).
  const language = useLanguage();
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  // P8-3: where the last folder export went (「导完写一句导出到哪了」).
  const [exportedTo, setExportedTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // ⚠️ **「压缩」不在这个对话框里了**（WORKPLAN-2026-08-20 §9.6.2，2026-08-21）。
  // Ocean:「压缩功能不要放在 pack 里面，放到右边栏，他不是和 pack 绑定的工作。」
  // 他是对的 —— 压缩改的是**库里的块**，不是这一次打包；挂在这儿等于说「只有你要粘贴的
  // 时候才需要压缩」，而实际上反过来：压缩过的库，每一次读都受益。
  // ⛔ 别把入口加回来：两个门通向同一件事，是 §9.6.2 点名要拆掉的东西。
  // §17 range selector: per-pack, defaults to everything — deliberately not persisted,
  // it is a per-task choice rather than a standing fact about this user.
  const [range, setRange] = useState<PackRange>('all');
  // §1.1, and unlike the range above this one IS persisted: the range is a per-task
  // choice, while "who am I pasting to" is a standing fact about how this user works.
  const instructions = useSettingsStore((s) => s.packInstructions);
  const updateSettings = useSettingsStore((s) => s.update);

  // assemble is a synchronous pure function — memoize it so re-renders don't re-pack the
  // whole thread. It's still fast (<1ms on small threads) but this keeps the textarea
  // diff-free between renders.
  // ⚠️ v15: narrowing the range no longer narrows the files. A file belongs to the project,
  // not to any block in it, so "the last 20 blocks" says nothing about which files the
  // project holds — dropping them from a narrowed pack would hide the project's own
  // material rather than match the slice.
  const { text, packedCount } = useMemo(() => {
    const packedBlocks = filterBlocksForRange(blocks, range);
    return {
      text: assemble({
        thread,
        blocks: packedBlocks,
        attachments,
        // P6-4: the whole project's numbers — a file on a block outside the range still says which.
        fileAnchorSeqs: blockSeqMap(blocks),
        refTitles,
        refBlocks,
        // B-3: a narrowed pack must say so in its header, or the AI it gets pasted to
        // reads the slice as the whole project.
        scope: { range, total: blocks.length },
        images,
        instructions,
        outputLanguage: language,
      }),
      packedCount: packedBlocks.length,
    };
  }, [thread, blocks, attachments, refTitles, refBlocks, images, range, instructions, language]);

  // P8-3 — the files and pictures that go along (Ocean 2026-09-30 §9.2 第 12 条, 10-08 第 50 条,
  // 10-10 第 52–53 条). Everything starts ticked; the user turns some off. Not remembered — like
  // the range, it is a choice about this one export.
  const exportable = useMemo(() => exportableFiles(attachments), [attachments]);
  const sizes = useSourceSizes(exportable);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(() => new Set());
  const [picturesOn, setPicturesOn] = useState(true);
  const picked = useMemo(() => pickedFiles(exportable, sizes, unticked), [exportable, sizes, unticked]);
  const pictures = useMemo(() => {
    const list = packedPictures(blocks, range, images, Date.now()).flatMap((p) => p.images);
    return { count: list.length, bytes: list.reduce((sum, i) => sum + (i.sizeBytes ?? 0), 0) };
  }, [blocks, range, images]);
  // What 导出 writes. ⚠️ Not `text`: in an export a ticked file links to its copy, and a picture
  // is `images/…` when taken and `![caption](image)` when not — never a path of this computer.
  // 「复制」 keeps `text`, exactly as before (§9.2 第 47 / 48 条).
  const exportPlan = useMemo(
    () =>
      buildProjectExport({
        thread,
        blocks,
        attachments,
        range,
        refTitles,
        refBlocks,
        images,
        choice: { files: picked, images: picturesOn },
        instructions,
        outputLanguage: language,
      }),
    [thread, blocks, attachments, range, refTitles, refBlocks, images, picked, picturesOn, instructions, language],
  );
  const toFolder = carriesAnything(exportPlan);
  const gaps = useMemo(() => packFileGaps(attachments), [attachments]);
  const gapLine = (g: FileGap): string =>
    g.reason === 'notInPack'
      ? t('{name}：未开启「纳入打包」', { name: g.name })
      : g.reason === 'cut'
        ? t('{name}：仅包含前 {n} 个字符', { name: g.name, n: EXTRACT_CHAR_CAP })
        : g.reason === 'failed'
          ? t('{name}：Spool 无法读取其中的文字', { name: g.name })
          : t('{name}：Spool 没有它的文本', { name: g.name });
  // P8 验收第一轮 (Ocean 2026-10-10: 「打包项目不能给项目文件夹命名，只能选择默认名字」) — the same box the
  // workspace export has. null = 「还没改过」: the box shows the suggested name, and an emptied box
  // falls back to it rather than exporting a folder called nothing.
  const defaultName = `${sanitizeFolderName(thread.title, t('无标题'))}-${formatPackDate(Date.now()).replace(/-/g, '')}`;
  const [nameEdit, setNameEdit] = useState<string | null>(null);

  const toggleFile = (id: string) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAllFiles = () => {
    const found = exportable.filter((a) => isFound(sizes, a));
    setUnticked(found.every((a) => picked.has(a.id)) ? new Set(exportable.map((a) => a.id)) : new Set());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const backdrop = useMemo(() => createBackdropClose(onClose), [onClose]);

  const onCopy = async () => {
    await writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const flashExported = () => {
    setExported(true);
    setTimeout(() => setExported(false), 1500);
  };

  // P2 · B1（Ocean 09-30「导出 .md 为主，留一个复制按键」）。Rust 一个字节不改。
  // P8-3：有要拷的 ⇒ 选一个文件夹，在里面新建「项目名-日期」，放 pack.md + files/ + images/；
  // 一样都没有 ⇒ 照旧存单个 .md。⚠️ 没有图的项目，单个 .md 和「复制」逐字节一样；有图但不带时，
  // 图片那几行是 `![注释](image)`（第 52 条），这是两者唯一的不同。
  const onExport = async () => {
    // The list's sizes decide which files can go; a press before they are in waits for them
    // rather than exporting a guess. (Not `disabled`: that would cost the button its autoFocus.)
    if (busy || (exportable.length > 0 && sizes === null)) return;
    setExportError(null);
    setExportedTo(null);
    if (!toFolder) {
      // The save dialog is where a single .md gets its name.
      const dest = await save({
        title: t('导出 .md'),
        defaultPath: `${defaultName}.md`,
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (!dest) return; // cancelled — not an error
      try {
        await invoke('write_pack_file', { dest, content: exportPlan.file.content });
        flashExported();
      } catch (e) {
        console.error('[pack] export failed', e);
        setExportError(t('无法导出——换个位置保存试试'));
      }
      return;
    }
    // Same picker as the workspace export (WorkspacePackHost).
    const parent = await open({ directory: true, multiple: false, title: t('导出到哪个文件夹？') });
    if (parent == null) return; // cancelled — not an error
    setBusy(true);
    try {
      const done = await invoke<{ root: string; skipped: number }>('write_pack_export', {
        parent,
        folderName: sanitizeFolderName(nameEdit ?? defaultName, defaultName),
        files: [exportPlan.file],
        copies: exportPlan.copies,
        images: exportPlan.pictures,
      });
      setExportedTo(
        done.skipped > 0
          ? t('已导出到 {path}（文件夹内的 {n} 个替身未复制）', { path: done.root, n: done.skipped })
          : t('已导出到 {path}', { path: done.root }),
      );
      flashExported();
    } catch (e) {
      console.error('[pack] folder export failed', e);
      setExportError(exportErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-8"
      {...backdrop}
    >
      <div
        className="flex max-h-[80vh] w-[640px] flex-col rounded-lg border border-line-strong bg-paper"
        style={{ boxShadow: 'var(--shadow-toast)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-none items-center justify-between border-b border-line px-5 py-3">
          <div>
            <div className="font-serif text-lg text-ink">{t('打包上下文')}</div>
            <div className="mt-0.5 text-[11px] text-muted">
              {t('本地生成 · 可直接粘贴给 AI')}
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-muted hover:bg-paper-2 hover:text-ink"
            aria-label={t('关闭')}
          >
            <X size={14} />
          </button>
        </header>

        {/* §17 range picker (pulled forward from v1.5): same quiet pill pattern. 全部 is
            the default and keeps output byte-identical to pre-range packs. */}
        <div className="flex flex-none items-center gap-2 border-b border-line bg-paper-2/30 px-5 py-2 text-[11px]">
          <span className="text-muted">{t('打包范围？')}</span>
          <div className="flex flex-wrap items-center gap-1">
            {PACK_RANGE_KEYS.map((k) => {
              const active = range === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRange(k)}
                  title={t(RANGE_HINTS[k])}
                  className={`rounded-md border px-2 py-0.5 transition-colors ${
                    active
                      ? 'border-accent text-accent'
                      : 'border-line bg-paper text-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {t(RANGE_LABELS[k])}
                </button>
              );
            })}
          </div>
        </div>

        {/* DESIGN_CONTEXT_HYGIENE §1.1: the reading instructions are ON by default
            (Ocean 2026-08-08, reversing the original OFF) — they are the one thing that
            stops a chatbot essay from being read as fact. What it costs is stated on the
            row rather than hidden in a tooltip, so a user who wants the short pack knows
            what unticking it drops. The choice is remembered. */}
        <div className="flex flex-none items-center gap-2 border-b border-line bg-paper-2/30 px-5 py-2 text-[11px]">
          <label className="flex cursor-pointer items-center gap-1.5 text-muted hover:text-ink">
            <input
              type="checkbox"
              checked={instructions}
              onChange={(e) => void updateSettings({ packInstructions: e.target.checked })}
              className="h-3 w-3 accent-[var(--accent)]"
            />
            <span>{t('附上「阅读说明」')}</span>
          </label>
          <span className="text-muted/70">
            {t('告诉另一个 AI 哪些内容可以当作依据、哪些只是别的 AI 写的。增加 {n} 个字符', {
              n: INSTRUCTION_HEADER.length.toLocaleString(),
            })}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.55] text-ink-2">
            {text}
          </pre>
        </div>

        {(exportable.length > 0 || pictures.count > 0) && (
          <PackCopyList
            groups={[{ key: thread.id, files: exportable }]}
            seqs={blockSeqMap(blocks)}
            sizes={sizes}
            picked={picked}
            onToggle={toggleFile}
            onToggleAll={toggleAllFiles}
            pictures={pictures}
            picturesOn={picturesOn}
            onTogglePictures={() => setPicturesOn((on) => !on)}
          />
        )}

        {toFolder && (
          <div className="flex flex-none items-center gap-2 border-t border-line bg-paper-2/30 px-5 py-2 text-[11px]">
            <span className="flex-none text-muted">{t('文件夹名称')}</span>
            <input
              value={nameEdit ?? defaultName}
              onChange={(e) => setNameEdit(e.target.value)}
              spellCheck={false}
              className="min-w-0 flex-1 rounded-md border border-line bg-paper px-2 py-0.5 text-ink outline-none transition-colors focus:border-accent"
            />
          </div>
        )}

        {/* P14 (H3): 「复制」 carries the text only of the files ticked 「打包可读」, cut at 8000 — say it, or the
            user pastes this thinking every file went along (2026-11-04 T03). Hover for which and why. */}
        {gaps.length > 0 && (
          <div
            title={gaps.map(gapLine).join('\n')}
            className="flex-none border-t border-line bg-paper-2/30 px-5 py-2 text-[11px] text-muted"
          >
            {t('有 {n} 个文件的正文未完整包含在此次打包中——复制时请把它们一并发送，或直接使用「导出文件夹」', {
              n: gaps.length,
            })}
          </div>
        )}

        <footer className="flex flex-none items-center justify-between gap-3 border-t border-line bg-paper-2/40 px-5 py-3 text-xs">
          <span className="min-w-0 truncate text-muted" title={exportError ?? exportedTo ?? undefined}>
            {exportError ??
              exportedTo ??
              t('{packed} / {total} 个块 · {chars} 个字符', { packed: packedCount, total: blocks.length, chars: text.length.toLocaleString() })}
          </span>
          <div className="flex flex-none items-center gap-2">
          <button
            onClick={() => void onCopy()}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
              copied
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-line bg-paper text-muted hover:border-line-strong hover:text-ink'
            }`}
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            <span>{copied ? t('已复制') : t('复制')}</span>
          </button>
          <button
            onClick={() => void onExport()}
            autoFocus
            className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 transition-colors ${
              exported
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-line-strong bg-paper text-ink hover:border-accent hover:text-accent'
            }`}
          >
            {exported ? <Check size={12} /> : toFolder ? <FolderDown size={12} /> : <FileDown size={12} />}
            <span>
              {exported
                ? t('已导出')
                : busy
                  ? t('正在导出…')
                  : toFolder
                    ? t('导出文件夹')
                    : t('导出 .md')}
            </span>
          </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
