import { ChevronDown, ChevronRight, FolderGit2, FolderPlus, Package, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import MenuDeleteItem from '@/components/ui/MenuDeleteItem';
import { useMenuPosition } from '@/components/ui/useMenuPosition';
import type { Thread } from '@/lib/db/threads';
import type { Workspace } from '@/lib/db/workspaces';
import { noticeRenamed } from '@/lib/names/renameNotice';
import { DROP_WORKSPACE_ATTR } from '@/lib/sidebar/railDrag';
import { isImeComposing } from '@/lib/utils/ime';
import { useT } from '@/lib/i18n';
import { subtreeWorkspaceIds } from '@/lib/workspaces/archive';
import type { WorkspaceNode } from '@/lib/workspaces/tree';
import { buildWorkspaceTree, compareWorkspaceTitles } from '@/lib/workspaces/tree';
import { useFolderStore } from '@/stores/folderStore';
import { useRailDragStore } from '@/stores/railDragStore';
import { useThreadsStore } from '@/stores/threadsStore';
import { useWorkspacesStore } from '@/stores/workspacesStore';
import SectionLabel from './SectionLabel';
import ThreadListItem from './ThreadListItem';

interface Props {
  node: WorkspaceNode;
  threadsByWorkspace: Record<string, Thread[]>;
  activeThreadId: string | null;
  /** Which groups are drawn open (Sidebar decides — lib/workspaces/open). */
  openIds: ReadonlySet<string>;
  setOpen: (ids: string[], open: boolean) => void;
  /** 归档 section only: the live workspaces above an archived sub-workspace, shown in front
   *  of its name as 「上级 / 子工作区」 (lib/workspaces/archive). */
  ancestors?: Workspace[];
}

// Thread ordering within a group (§9.9): live threads on top — those with a deadline by
// urgency, the rest by recency; done stays at the very bottom (dimmed by ThreadListItem
// itself). ⚠️ The 沉睡 row that used to sit between them is gone (Ocean 2026-09-30 #10):
// the rail stays short by folding whole workspaces instead.
const sortThreads = (threads: Thread[]): { fresh: Thread[]; done: Thread[] } => {
  const live = threads.filter((t) => t.status !== 'done');
  const done = threads.filter((t) => t.status === 'done');
  const withDeadline = live
    .filter((t) => t.deadline != null)
    .sort((a, b) => a.deadline! - b.deadline!);
  const noDeadline = live
    .filter((t) => t.deadline == null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  done.sort((a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt));
  return { fresh: [...withDeadline, ...noDeadline], done };
};

export default function WorkspaceGroup({
  node,
  threadsByWorkspace,
  activeThreadId,
  openIds,
  setOpen,
  ancestors = [],
}: Props) {
  const t = useT();
  const workspace = node.workspace;
  const threads = threadsByWorkspace[workspace.id] ?? [];
  const collapsed = !openIds.has(workspace.id);
  const [editing, setEditing] = useState(false);
  const [titleInput, setTitleInput] = useState(workspace.title);
  const inputRef = useRef<HTMLInputElement>(null);
  // Only this group's own highlight — the store changes on every pointermove, this is a
  // boolean, so a group re-renders when the drag enters or leaves IT and not otherwise.
  const dragOver = useRailDragStore((s) => s.overWorkspaceId === workspace.id);
  // P9Y 第二轮 (第 210 条): a single click on the name opens the workspace's page; this one is open.
  const openWorkspace = useThreadsStore((s) => s.openWorkspace);
  const pageOpen = useThreadsStore((s) => s.pinnedView === 'workspace' && s.workspaceViewId === workspace.id);
  const linked = useFolderStore((s) => s.linked.find((l) => l.workspaceId === workspace.id));

  const allWorkspaces = useWorkspacesStore((s) => s.workspaces);
  const rename = useWorkspacesStore((s) => s.rename);
  const createWorkspace = useWorkspacesStore((s) => s.create);
  const moveWorkspace = useWorkspacesStore((s) => s.move);
  const removeWorkspace = useWorkspacesStore((s) => s.remove);
  const setPackingWorkspace = useWorkspacesStore((s) => s.setPacking);
  const setArchiving = useWorkspacesStore((s) => s.setArchiving);
  const createThread = useThreadsStore((s) => s.create);
  const selectThread = useThreadsStore((s) => s.select);
  const removeThread = useThreadsStore((s) => s.remove);
  const selectedIds = useThreadsStore((s) => s.selectedIds);

  // Sync titleInput when external workspace title changes (e.g. another tab edits)
  useEffect(() => {
    if (!editing) setTitleInput(workspace.title);
  }, [workspace.title, editing]);

  // Enter / Esc end the edit and the box then goes away, which may blur it — one commit.
  const committedRef = useRef(false);

  useEffect(() => {
    if (editing) {
      committedRef.current = false;
      inputRef.current?.focus();
    }
  }, [editing]);

  // Debounce save while editing
  useEffect(() => {
    if (!editing) return;
    if (titleInput === workspace.title) return;
    const t = setTimeout(() => {
      void rename(workspace.id, titleInput);
    }, 200);
    return () => clearTimeout(t);
  }, [titleInput, workspace.title, workspace.id, editing, rename]);

  // P9-1: the name typed may have been stored as 「<name> 2」 (taken on this level). Said once,
  // here, when the user is done — not by the 200ms saves while they are still typing. A save
  // the debounce had not run yet is made now rather than dropped.
  const exitEdit = () => {
    setEditing(false);
    if (committedRef.current) return;
    committedRef.current = true;
    const asked = titleInput;
    if (asked === workspace.title) return;
    void rename(workspace.id, asked).then((stored) => noticeRenamed('workspace', asked, stored));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isImeComposing(e.nativeEvent)) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      exitEdit();
    }
  };

  const onAddThread = async () => {
    const t = await createThread(workspace.id);
    selectThread(t.id);
  };

  // v23: right-click the heading → move this workspace into another one, or back out to the
  // top. The same interaction a project row already has (ThreadListItem §9.2), for the same
  // reason: it is the one path that works without a drag, and it can list only the legal
  // destinations rather than letting the user find out on drop.
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuPos = useMenuPosition(menu);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  };

  // Everything this workspace could legally be moved into: not itself, not its current
  // parent (that move does nothing), and ⚠️ not anything nested inside it — that one would
  // build a ring, and setWorkspaceParent throws on it. Filtering here means the user is
  // never offered a destination that will fail.
  // ⚠️ Over the FULL tree, not `node`: the rail takes an archived sub-workspace out of its
  // parent's `node.children` (lib/workspaces/archive), but it is still inside — offered as a
  // destination it would build that ring, and deleting the parent still takes it along.
  const subtreeIds = useMemo(
    () => subtreeWorkspaceIds(buildWorkspaceTree(allWorkspaces), workspace.id),
    [allWorkspaces, workspace.id],
  );
  const moveTargets = useMemo(
    () =>
      allWorkspaces
        .filter((w) => !subtreeIds.has(w.id) && w.id !== workspace.parentId)
        .sort(compareWorkspaceTitles),
    [allWorkspaces, subtreeIds, workspace.parentId],
  );

  // 归档 is offered only while it would finish something: an empty workspace cannot be
  // archived (lib/workspaces/archive), and an all-done one already is.
  const unfinished = useMemo(
    () =>
      [...subtreeIds].reduce(
        (n, id) =>
          n + (threadsByWorkspace[id] ?? []).filter((th) => th.status !== 'done').length,
        0,
      ),
    [subtreeIds, threadsByWorkspace],
  );

  const { fresh, done } = useMemo(() => sortThreads(threads), [threads]);
  const headerTitle = [...ancestors, workspace]
    .map((w) => w.title.trim() || t('无标题'))
    .join(' / ');

  // v23: the rows of THIS group, in the order they are drawn — what ⇧-click measures a run
  // against.
  const orderedIds = useMemo(() => [...fresh, ...done].map((th) => th.id), [fresh, done]);

  return (
    /* The drop zone for a project drag (lib/sidebar/railDrag). It is an attribute rather
       than a handler because the drag hit-tests with elementFromPoint, which returns the
       INNERMOST element under the cursor — so a drop on 「材料准备」 lands there and not in
       its parent 「升学」, without either group having to stop an event travelling through it. */
    <div
      {...{ [DROP_WORKSPACE_ATTR]: workspace.id }}
      className={`relative mt-3.5 rounded-md ${node.depth > 0 ? 'pl-3' : ''} ${
        dragOver ? 'bg-accent/5 ring-1 ring-accent/50' : ''
      }`}
    >
      {/* v23 — 「这块在上面那个工作区里面」, said by the indent.

          ⚠️ It was a hairline in the gutter first (Ocean picked that on 2026-08-17 from a
          sketch, before it existed). Installed, he overruled it the same day:
          「竖线体现不出文件夹的从属关系，尤其是项目数量多的时候」 — a line running down the
          side of twenty rows says 「something spans these」, not 「these are inside that」.

          ⚠️⚠️ This is the deliberate exception to SectionLabel's one-left-edge rule, and the
          reason that rule survives it is in that file — read it before "fixing" this back.
          `pl-3` is per LEVEL, not per depth: a nested group renders inside its parent's
          padded div, so the steps compound on their own and any depth works. */}
      {/* ⚠️ This used to be a 16px serif name with the collapse chevron in front of it, and it
          was the loudest of the three heading styles the rail had grown (Ocean 2026-08-11:
          「没有严谨的结构，很散乱」). It is a SectionLabel now, same as 最近/聚焦 — see that file
          for why the left edge is the thing being protected.

          Two consequences worth not undoing by accident:
          - **The chevron follows the name.** In front of it, it pushed the name off the rail's
            one left edge; parked at the far right it read as unattached to the name.
          - **The name is not uppercased in EN** (uppercaseInEn={false}) — it is the user's own
            text, unlike 最近/聚焦. */}
      <SectionLabel uppercaseInEn={false} className="group" onContextMenu={onContextMenu}>
        {editing ? (
          <input
            ref={inputRef}
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onBlur={exitEdit}
            onKeyDown={handleKeyDown}
            placeholder={t('无标题')}
            className="min-w-0 flex-1 bg-transparent text-[12px] tracking-wide text-muted outline-none"
          />
        ) : (
          /* ⚠️ `py-1 -my-1` (and the same on the chevron): the heading is 10.5px now, and a
             10px-tall double-click target for 重命名 is not one. The negative margin gives
             the hit area back without giving the row height back, which would put workspace
             headings on a different rhythm from 最近/聚焦. */
          /* P9Y 第二轮 (Ocean 10-25 第 210 条:「直接把工作区做成可点击，类似左侧边栏顶部的项目管理」): a click
             opens the workspace's page, a double click still renames — the two never meant the same thing. */
          <button
            onClick={() => openWorkspace(workspace.id)}
            onDoubleClick={() => setEditing(true)}
            className={`-my-1 min-w-0 truncate rounded py-1 text-left transition-colors hover:text-ink ${
              pageOpen ? 'text-ink' : ''
            }`}
            title={t('单击打开工作区页面，双击重命名')}
          >
            {headerTitle}
          </button>
        )}

        {linked && (
          <span
            className="flex-none"
            style={linked.ahead ? { color: 'var(--status-parked)' } : undefined}
            title={
              linked.ahead
                ? t('已关联到 {path}；自上次同步后，那里的某个现状文件有变动', { path: linked.short })
                : t('已关联到 {path}', { path: linked.short })
            }
          >
            <FolderGit2 size={10} />
          </span>
        )}

        <button
          onClick={() => setOpen([workspace.id], collapsed)}
          className="-m-0.5 flex-none rounded p-0.5 text-muted hover:text-ink"
          aria-label={collapsed ? t('展开') : t('收起')}
        >
          {collapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
        </button>

        <button
          onClick={() => void onAddThread()}
          className="invisible ml-auto flex-none rounded p-0.5 text-muted hover:bg-paper-2 hover:text-ink group-hover:visible"
          aria-label={t('新建项目')}
          title={t('新建项目')}
        >
          <Plus size={12} />
        </button>

        {/* v23 — 「可以在每个工作区内再新建工作区」 (Ocean 2026-08-15). It sits next to ＋ on the
            same hover, because a folder inside a folder is the same kind of act as a project
            inside a folder: the icon is what says which one you get. */}
        {/* ⚠️ Opens this group and the new one: groups start folded, and a folder made inside
            a folded one would otherwise appear nowhere. */}
        <button
          onClick={() =>
            void createWorkspace('', workspace.id).then((w) => setOpen([workspace.id, w.id], true))
          }
          className="invisible flex-none rounded p-0.5 text-muted hover:bg-paper-2 hover:text-ink group-hover:visible"
          aria-label={t('新建子工作区')}
          title={t('新建子工作区')}
        >
          <FolderPlus size={12} />
        </button>

        {/* 打包整个工作区 (DESIGN_WORKSPACE_PACK §1.1 方案乙 — Ocean 2026-08-17). It joins ＋ and
            📁+ on the same hover rather than inventing a menu, because it is the same kind of
            act on the same row: what you get is said by which icon you press.

            ⚠️ A BOX, not a folder — and specifically the same box 项目管理 and the project
            header already use for 打包. It was FolderDown for an afternoon, and Ocean's
            verdict was 「新建文件夹和打包文件夹长得太像了，有误导性」: two folder outlines side
            by side, one making a folder and one reading one, is a coin toss. The rule the
            comment above states (「what you get is said by which icon you press」) only works
            if the icons are not the same drawing. */}
        <button
          onClick={() => setPackingWorkspace(workspace.id)}
          className="invisible flex-none rounded p-0.5 text-muted hover:bg-paper-2 hover:text-ink group-hover:visible"
          aria-label={t('打包整个工作区')}
          title={t('打包整个工作区')}
        >
          <Package size={12} />
        </button>

        {/* ⚠️ The hover 🗑 used to be here too. Same rule as the project rows (Ocean
            2026-08-17): 「左侧边栏不直接显示」删除, it lives behind the right-click menu. Two
            different ways to delete two kinds of row in one rail would be the inconsistency
            2026-08-11 was about. */}
      </SectionLabel>

      {/* ⚠️ No `pl-5` of its own: within one level, a project row sits at the same left edge
          whether it is here, under 最近, or under 聚焦 — that single vertical is what 变体 A
          bought, and it is still what says 「这些是同一种东西」. The only thing that moves a
          row off it is the depth of the workspace it lives in (see the group's `pl-3`), which
          is information rather than an accident of which section drew it. */}
      {!collapsed && (
        <ul className="space-y-0.5">
          {fresh.length + done.length === 0 && (
            <li
              onClick={() => void onAddThread()}
              className="cursor-pointer rounded px-3 py-1.5 text-xs italic text-muted hover:bg-paper-2/50"
            >
              {t('+ 创建第一个项目')}
            </li>
          )}
          {fresh.map((th) => (
            <ThreadListItem
              key={th.id}
              thread={th}
              active={th.id === activeThreadId}
              selected={selectedIds.has(th.id)}
              ordered={orderedIds}
              onSelect={() => selectThread(th.id)}
              onDelete={() => void removeThread(th.id)}
            />
          ))}
          {done.map((th) => (
            <ThreadListItem
              key={th.id}
              thread={th}
              active={th.id === activeThreadId}
              selected={selectedIds.has(th.id)}
              ordered={orderedIds}
              onSelect={() => selectThread(th.id)}
              onDelete={() => void removeThread(th.id)}
            />
          ))}
        </ul>
      )}

      {/* The workspaces inside this one, drawn by the same component one level down. They
          hang below this workspace's own projects, and collapsing the parent takes them with
          it — that is what「收起一个文件夹」means. */}
      {!collapsed &&
        node.children.map((child) => (
          <WorkspaceGroup
            key={child.workspace.id}
            node={child}
            threadsByWorkspace={threadsByWorkspace}
            activeThreadId={activeThreadId}
            openIds={openIds}
            setOpen={setOpen}
          />
        ))}

      {menu && (
        <div
          role="menu"
          ref={menuPos.ref}
          /* ⚠️ max-height + scroll, not just clamping: a library with twenty workspaces makes
             the 移进工作区 list taller than the window, and then no position fits it. */
          className="fixed z-50 max-h-[calc(100vh-16px)] min-w-[160px] overflow-y-auto rounded-md border border-line-strong bg-paper py-1 shadow-[var(--shadow-card)]"
          style={menuPos.style}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {workspace.parentId !== null && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void moveWorkspace(workspace.id, null);
                setMenu(null);
              }}
              className="block w-full px-3 py-1 text-left text-xs text-ink hover:bg-paper-2"
            >
              {t('移到最外层')}
            </button>
          )}
          <div className="px-3 py-1 text-[13px] text-muted">{t('移入工作区')}</div>
          {moveTargets.length === 0 ? (
            <div className="px-3 py-1 text-xs text-muted">{t('没有其他工作区')}</div>
          ) : (
            moveTargets.map((ws) => (
              <button
                key={ws.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  void moveWorkspace(workspace.id, ws.id);
                  setMenu(null);
                }}
                className="block w-full px-3 py-1 text-left text-xs text-ink hover:bg-paper-2"
              >
                {ws.title.trim() || t('无标题')}
              </button>
            ))
          )}
          <div className="mt-1 border-t border-line pt-1">
            {unfinished > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setArchiving(workspace.id);
                  setMenu(null);
                }}
                className="block w-full px-3 py-1 text-left text-xs text-ink hover:bg-paper-2"
              >
                {t('归档')}
              </button>
            )}
            <MenuDeleteItem
              label={
                subtreeIds.size > 1
                  ? t('删除工作区（含里面的子工作区）')
                  : t('删除工作区')
              }
              onConfirm={() => {
                void removeWorkspace(workspace.id);
                setMenu(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
