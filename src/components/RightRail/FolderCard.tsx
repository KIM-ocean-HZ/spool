import { open } from '@tauri-apps/plugin-dialog';
import { ArrowRight, ChevronDown, ChevronRight, FolderGit2, MoreHorizontal } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import RailSection from './RailSection';
import { ConnectDialog, DiffDialog, DisconnectDialog, PointersDialog, StateFilesDialog } from './FolderDialogs';
import {
  folderError,
  inspectFolder,
  relocateFolder,
  rewriteProtocol,
  type FolderCandidate,
  type FolderInspect,
  type FolderLocation,
  type FolderView,
} from '@/lib/folders/api';
import { shortRel, stateTag } from '@/lib/folders/view';
import { dateLocale, useT } from '@/lib/i18n';
import { openTarget } from '@/lib/utils/openTarget';
import type { Thread } from '@/lib/db/threads';
import { useCompressStore } from '@/stores/compressStore';
import { useStaleScope } from '@/components/Compress/useStaleScope';
import { useFolderStore } from '@/stores/folderStore';
import { useThreadsStore } from '@/stores/threadsStore';
import { toast } from '@/stores/toastStore';

// P9Y (task book §3.1) and its second round (§8, Ocean 10-25 第 210 条:「需要整个工作区直接连接到一个
// 项目文件夹上」) — a folder is linked to a WORKSPACE.
//
//   * `FolderPanel` is the whole thing, on the workspace page: connect, what changed, the state files,
//     SPOOL.md, 「让 AI 读到它」, change folder, disconnect.
//   * `FolderCard` (default) is a project's right rail: which folder the project's workspace is
//     linked to, whether it moved ahead, 「拿仓库对一遍」 (P16-4), and the way to the workspace page.
//
// ⚠️ Looked at when on screen and when the window comes back to the front — ⛔ never in the
// background. One colour for attention (the one 项目文件 uses for a missing file), no warning signs.

const ATTENTION = { color: 'var(--status-parked)' } as const;

const LOST: Partial<Record<FolderLocation, string>> = {
  offline: '这个文件夹所在的磁盘未连接',
  trash: '这个文件夹在废纸篓里',
  deleted: '这个文件夹已删除',
  unknown: 'Spool 找不到这个文件夹',
};

const pickFolder = async (): Promise<string | null> => {
  const picked = await open({ multiple: false, directory: true });
  return typeof picked === 'string' ? picked : null;
};

const useDay = () => (ms: number): string =>
  new Date(ms).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });

/** 「上次同步 10-14 · 之后改了 2 份现状文件」 */
const useSyncLine = () => {
  const t = useT();
  const day = useDay();
  return (v: FolderView): string => {
    const changed = v.state.filter((s) => stateTag(s) !== null).length;
    return v.state.length === 0
      ? t('上次同步于 {day} · 尚未选择现状文件', { day: day(v.syncedAt) })
      : changed > 0
        ? t('上次同步于 {day} · 此后有 {n} 份现状文件发生变化', { day: day(v.syncedAt), n: changed })
        : t('上次同步于 {day} · 现状文件无变化', { day: day(v.syncedAt) });
  };
};

function StateList({ v }: { v: FolderView }) {
  const t = useT();
  if (v.state.length === 0) return null;
  return (
    <ul>
      {v.state.map((s) => {
        const tag = stateTag(s);
        return (
          <li key={s.spec} className="flex items-baseline gap-2 text-[11px]">
            <span className="min-w-0 truncate font-mono text-ink-2" title={s.path ?? s.spec}>
              {shortRel(s.path ?? s.spec)}
            </span>
            <span className="ml-auto flex-none" style={tag ? ATTENTION : undefined}>
              {tag === 'changed' ? t('已修改') : tag === 'gone' ? t('已缺失') : <span className="text-muted">{t('现状')}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// P16-4 (DISCOVERED-20261030-4 甲, Ocean 11-09 第 276 条): 「已经对过了」 is gone — Ocean 10-30: 「意义不明，我看不懂
// 这是在干什么；有摩擦，每次用户需要自己 update」. The sync clock now moves when a repo check has been dealt with, or
// when the AI working in the repository says so (mark_folder_synced); the weekly follow-up no longer waits on it. What
// is left here is the last sync's note, and — on a project — the way to check the project against the folder.
function SyncNote({ v }: { v: FolderView }) {
  if (!v.syncNote) return null;
  return (
    <p className="min-w-0 truncate text-[11px] text-muted" title={`${v.syncBy ?? ''} · ${v.syncNote}`}>
      {v.syncNote}
    </p>
  );
}

/** 「拿仓库对一遍」: opens the 过期检测 tab and runs it in whichever scope that tab is on — since P16-7 (第 286 条)
 *  both scopes carry the repository when the project is linked, so this is the same check as the button there. */
function RepoCheckButton({ v, threadId }: { v: FolderView; threadId: string }) {
  const t = useT();
  const busy = useCompressStore((s) => s.running || s.batchRunning);
  const { scope, workspaceId } = useStaleScope(threadId);
  const running = useCompressStore(
    (s) =>
      s.running &&
      ((s.runningKind === 'repo' && s.runningThreadId === threadId) ||
        (s.runningKind === 'stale' && s.runningKey === `w:${workspaceId}`)),
  );
  const runProject = useCompressStore((s) => s.runRepoCheck);
  const runWorkspace = useCompressStore((s) => s.runStaleScanWorkspace);
  const run = (id: string): Promise<void> =>
    scope === 'workspace' && workspaceId ? runWorkspace(workspaceId, { repoFrom: id }) : runProject(id);
  const setTab = useCompressStore((s) => s.setTab);
  return (
    <div className="flex items-center gap-2 pt-0.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setTab(threadId, 'stale');
          void run(threadId);
        }}
        title={t('打开「过期检测」并对照仓库检查；结果会显示在那个页面上，在你点击确认前不会改动任何内容')}
        className={`flex flex-none items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 text-[11px] transition-colors disabled:opacity-40 ${
          v.ahead ? 'border-accent text-accent hover:bg-accent/10' : 'border-line text-muted hover:border-line-strong hover:text-ink'
        }`}
      >
        {running ? t('正在检查…') : t('对照仓库检查')}
      </button>
    </div>
  );
}

type Open =
  | { kind: 'connect'; inspect: FolderInspect }
  | { kind: 'state'; candidates: FolderCandidate[] }
  | { kind: 'pointers' }
  | { kind: 'disconnect'; replacing: boolean }
  | { kind: 'diff' }
  | null;

/** The workspace page's folder section. `view` is what the workspace falls under (its own link or
 *  one above); null = nothing above it is linked either. */
export function FolderPanel({ workspaceId, title, view }: { workspaceId: string; title: string; view: FolderView | null }) {
  const t = useT();
  const day = useDay();
  const syncLine = useSyncLine();
  const reloadAll = useFolderStore((s) => s.reloadAll);
  const [dialog, setDialog] = useState<Open>(null);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setMenu(false);
  }, [workspaceId]);

  const startConnect = async (): Promise<void> => {
    const path = await pickFolder();
    if (!path) return;
    try {
      setDialog({ kind: 'connect', inspect: await inspectFolder(path) });
    } catch (e) {
      toast.error(folderError(e));
    }
  };

  const close = (): void => setDialog(null);
  const dialogs = ((): JSX.Element | null => {
    if (!dialog) return null;
    switch (dialog.kind) {
      case 'connect':
        return <ConnectDialog workspaceId={workspaceId} title={title} inspect={dialog.inspect} onClose={close} />;
      case 'state':
        return view ? <StateFilesDialog view={view} candidates={dialog.candidates} onClose={close} /> : null;
      case 'pointers':
        return view ? <PointersDialog view={view} onClose={close} /> : null;
      case 'disconnect':
        return view ? (
          <DisconnectDialog
            view={view}
            replacing={dialog.replacing}
            onClose={close}
            onDone={() => {
              close();
              if (dialog.replacing) void startConnect();
            }}
          />
        ) : null;
      case 'diff':
        return view ? (
          <DiffDialog
            workspaceId={view.workspaceId}
            onClose={close}
            onReplace={() => {
              close();
              void rewriteProtocol(view.workspaceId)
                .then(() => reloadAll())
                .catch((e) => toast.error(folderError(e)));
            }}
          />
        ) : null;
    }
  })();

  const connectButton = (label: string) => (
    <button
      type="button"
      onClick={() => void startConnect()}
      className="flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-[12px] text-ink-2 transition-colors hover:border-accent hover:text-accent"
    >
      <FolderGit2 size={12} className="flex-none" />
      {label}
    </button>
  );

  if (!view || view.inherited) {
    return (
      <div className="space-y-2 text-[12px] leading-relaxed">
        {view ? (
          <p className="text-ink-2">
            {t('上层工作区「{ws}」已关联到 {path}；这里的项目都列在那里的 SPOOL.md 中。', { ws: view.workspace, path: view.short })}
          </p>
        ) : (
          <p className="text-muted">
            {t('将这个工作区关联到电脑上的某个文件夹（比如代码仓库或论文文件夹）。Spool 会留意那里的计划有没有变化，并在里面放一份 SPOOL.md，告诉在此工作的 AI 这些项目是什么。')}
          </p>
        )}
        {connectButton(view ? t('为这个工作区单独关联一个文件夹…') : t('关联文件夹…'))}
        {dialogs}
      </div>
    );
  }

  const v = view;
  const lost = LOST[v.location];
  const extra = v.changes.length;
  const link = 'text-muted transition-colors hover:text-accent hover:underline';

  // Ocean 10-26:「很乱，没有结构」— one header line for the folder itself, then one labelled row per
  // kind of information (sync, state files, other changes, SPOOL.md, main project). Same actions and
  // dialogs as before; only where they sit changed. Capped width so a tag never drifts to the far edge.
  const row = (label: string, body: ReactNode) => (
    <>
      <dt className="pt-px text-[11px] text-muted">{label}</dt>
      <dd className="min-w-0 space-y-1">{body}</dd>
    </>
  );

  return (
    <div className="max-w-xl text-[12px] leading-relaxed">
      <div className="flex items-baseline gap-2 border-b border-line/70 pb-2">
        <FolderGit2 size={13} className="flex-none translate-y-[2px] text-muted" />
        <button
          type="button"
          onClick={() => void openTarget(v.path).catch((e) => toast.error(String(e)))}
          title={v.path}
          className="min-w-0 truncate text-left text-sm text-ink hover:text-accent"
        >
          {v.name}
        </button>
        <span className="min-w-0 truncate font-mono text-[11px] text-muted">{v.short}</span>
        <button
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-label={t('更多')}
          title={t('更多')}
          className="ml-auto flex-none rounded p-0.5 text-muted transition-colors hover:text-ink"
        >
          <MoreHorizontal size={13} />
        </button>
      </div>
      {!lost && v.location === 'moved' && <p className="pt-1.5 text-[11px] text-muted">{t('文件夹换了位置，Spool 已经找到它。')}</p>}

      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2.5 pt-2.5">
        {lost ? (
          row(
            t('位置'),
            <>
              <p className="text-[11px]" style={ATTENTION}>
                {t(lost)}
              </p>
              <div className="flex flex-wrap gap-x-3 text-[11px]">
                <button
                  type="button"
                  className="text-accent hover:underline"
                  onClick={() =>
                    void pickFolder().then((p) => {
                      if (p)
                        void relocateFolder(v.workspaceId, p)
                          .then(() => reloadAll())
                          .catch((e) => toast.error(folderError(e)));
                    })
                  }
                >
                  {t('选择所在位置')}
                </button>
                <button type="button" className={link} onClick={() => setDialog({ kind: 'disconnect', replacing: false })}>
                  {t('断开连接')}
                </button>
              </div>
            </>,
          )
        ) : (
          <>
            {row(
              t('同步'),
              <>
                <p className="text-[11px]" style={v.ahead ? ATTENTION : undefined}>
                  <span className={v.ahead ? '' : 'text-ink-2'}>{syncLine(v)}</span>
                </p>
                <SyncNote v={v} />
              </>,
            )}

            {row(
              t('现状文件'),
              v.state.length === 0 ? (
                <p className="text-[11px] text-muted">{t('尚未选择')}</p>
              ) : (
                <ul className="space-y-0.5">
                  {v.state.map((s) => {
                    const tag = stateTag(s);
                    return (
                      <li key={s.spec} className="flex items-baseline gap-3 text-[11px]">
                        <span className="min-w-0 truncate font-mono text-ink-2" title={s.path ?? s.spec}>
                          {shortRel(s.path ?? s.spec)}
                        </span>
                        <span className="ml-auto flex-none" style={tag ? ATTENTION : undefined}>
                          {tag === 'changed' ? t('已修改') : tag === 'gone' ? t('已缺失') : <span className="text-muted">{t('无变化')}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ),
            )}

            {row(
              t('其他变化'),
              extra > 0 || v.commits.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setExpanded((x) => !x)}
                    className="flex items-center gap-1 text-left text-[11px] text-ink-2 transition-colors hover:text-accent"
                  >
                    <span>
                      {[
                        extra > 0 ? t('另有 {n} 个文件发生变化', { n: extra }) : null,
                        v.commits.length > 0 ? t('{n} 次提交', { n: v.commits.length }) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {expanded ? <ChevronDown size={11} className="flex-none" /> : <ChevronRight size={11} className="flex-none" />}
                  </button>
                  {expanded && (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto border-l border-line pl-3 text-[11px]">
                      {v.commits.length > 0 && (
                        <ul>
                          {v.commits.map((c) => (
                            <li key={`${c.at}-${c.title}`} className="flex gap-2">
                              <span className="flex-none tabular-nums text-muted">{day(c.at)}</span>
                              <span className="min-w-0 break-words text-ink-2">{c.title}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {extra > 0 && (
                        <ul>
                          {v.changes.slice(0, 50).map((c) => (
                            <li key={c.path} className="flex gap-2">
                              <span className="w-8 flex-none text-muted">
                                {c.kind === 'added' ? t('新增') : c.kind === 'deleted' ? t('已缺失') : t('已修改')}
                              </span>
                              <span className="min-w-0 break-all font-mono text-ink-2">{c.path}</span>
                            </li>
                          ))}
                          {extra > 50 && <li className="text-muted">{t('还有 {n} 项', { n: extra - 50 })}</li>}
                        </ul>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-muted">{t('无')}</p>
              ),
            )}

            {row(
              'SPOOL.md',
              <>
                <div className="flex flex-wrap items-baseline gap-x-2 text-[11px]">
                  <button
                    type="button"
                    className={link}
                    onClick={() => void openTarget(`${v.path}/SPOOL.md`).catch((e) => toast.error(String(e)))}
                  >
                    {t('打开')}
                  </button>
                  <span className="text-muted">·</span>
                  <button type="button" className={link} onClick={() => setDialog({ kind: 'pointers' })}>
                    {t('让 AI 读取它')}
                  </button>
                </div>
                {v.protocol === 'edited' && (
                  <p className="text-[11px]" style={ATTENTION}>
                    {t('你手动改过 SPOOL.md 里属于 Spool 的部分，因此项目有变动时，Spool 不会覆盖它。')}{' '}
                    <button type="button" className="text-accent hover:underline" onClick={() => setDialog({ kind: 'diff' })}>
                      {t('查看差异')}
                    </button>
                  </p>
                )}
                {(v.protocol === 'removed' || v.protocol === 'missing') && (
                  <p className="text-[11px] text-muted">
                    {v.protocol === 'missing' ? t('文件夹里已找不到 SPOOL.md。') : t('SPOOL.md 里已找不到属于 Spool 的部分。')}{' '}
                    <button
                      type="button"
                      className="text-accent hover:underline"
                      onClick={() =>
                        void rewriteProtocol(v.workspaceId)
                          .then(() => reloadAll())
                          .catch((e) => toast.error(folderError(e)))
                      }
                    >
                      {t('重新写入')}
                    </button>
                  </p>
                )}
              </>,
            )}

            {v.primaryTitle &&
              row(
                t('主项目'),
                <p className="truncate text-ink-2" title={t('在此文件夹中工作的 AI 默认会写回到这个项目')}>
                  {v.primaryTitle}
                </p>,
              )}
          </>
        )}
      </dl>

      {menu && (
        <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-line pt-1.5 text-[11px]">
          {!lost && (
            <button
              type="button"
              className={link}
              onClick={() => {
                setMenu(false);
                void inspectFolder(v.path)
                  .then((i) => setDialog({ kind: 'state', candidates: i.candidates }))
                  .catch((e) => toast.error(folderError(e)));
              }}
            >
              {t('更改现状文件')}
            </button>
          )}
          <button
            type="button"
            className={link}
            onClick={() => {
              setMenu(false);
              setDialog({ kind: 'disconnect', replacing: true });
            }}
          >
            {t('更改文件夹')}
          </button>
          <button
            type="button"
            className={link}
            onClick={() => {
              setMenu(false);
              setDialog({ kind: 'disconnect', replacing: false });
            }}
          >
            {t('断开连接')}
          </button>
        </div>
      )}
      {dialogs}
    </div>
  );
}

/** A project's right rail: the folder its workspace falls under. */
export default function FolderCard({ thread }: { thread: Thread }) {
  const t = useT();
  const view = useFolderStore((s) => s.views[thread.id]);
  const load = useFolderStore((s) => s.load);
  const openWorkspace = useThreadsStore((s) => s.openWorkspace);
  const syncLine = useSyncLine();

  useEffect(() => {
    void load(thread.id);
    const look = (): void => void load(thread.id);
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [thread.id, thread.workspaceId, load]);

  // Not looked yet: nothing, rather than a line that turns into a card a moment later.
  if (view === undefined) return null;

  const toWorkspace = (id: string, label: string) => (
    <button
      type="button"
      onClick={() => openWorkspace(id)}
      className="flex items-center gap-1 text-[11px] text-muted transition-colors hover:text-accent"
    >
      {label}
      <ArrowRight size={11} className="flex-none" />
    </button>
  );

  if (view === null) {
    return (
      <RailSection title={t('关联文件夹')}>
        <div className="px-3 text-[12px]">{toWorkspace(thread.workspaceId, t('所属工作区尚未关联文件夹 · 去关联'))}</div>
      </RailSection>
    );
  }

  const v = view;
  const lost = LOST[v.location];
  return (
    <RailSection title={t('关联文件夹')}>
      <div className="space-y-1 px-3 text-[12px] leading-relaxed">
        <button
          type="button"
          onClick={() => void openTarget(v.path).catch((e) => toast.error(String(e)))}
          title={v.path}
          className="flex w-full items-baseline gap-2 text-left"
        >
          <span className="min-w-0 truncate text-ink">{v.name}</span>
          <span className="ml-auto min-w-0 truncate font-mono text-[11px] text-muted">{v.short}</span>
        </button>
        <p className="text-[11px] text-muted">{t('通过工作区「{ws}」关联', { ws: v.workspace })}</p>
        {thread.isPrivate && (
          <p className="text-[11px] text-muted">{t('私密项目不会写入 SPOOL.md；在这个文件夹里工作的 AI 不会知道它的存在。')}</p>
        )}
        {lost ? (
          <p className="text-[11px]" style={ATTENTION}>
            {t(lost)}
          </p>
        ) : (
          <>
            <p className="text-[11px]" style={v.ahead ? ATTENTION : undefined}>
              <span className={v.ahead ? '' : 'text-muted'}>{syncLine(v)}</span>
            </p>
            <StateList v={v} />
            <SyncNote v={v} />
            <RepoCheckButton v={v} threadId={thread.id} />
          </>
        )}
        {toWorkspace(v.workspaceId, t('在工作区中管理'))}
      </div>
    </RailSection>
  );
}
