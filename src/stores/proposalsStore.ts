import { create } from 'zustand';
import * as files from '@/lib/db/fileAccess';
import type { FileAccessRequest } from '@/lib/db/fileAccess';
import * as fileProposals from '@/lib/db/fileProposals';
import type { FileProposal } from '@/lib/db/fileProposals';
import { approveFileProposal as approveFileProposalNow } from '@/lib/files/fileProposals';
import * as folderProposals from '@/lib/db/folderProposals';
import type { FolderProposal } from '@/lib/db/folderProposals';
import { folderError, setFolderPrimary, setFolderStateFiles } from '@/lib/folders/api';
import * as db from '@/lib/db/proposals';
import type { ProposalBatch } from '@/lib/db/proposals';
import * as followUp from '@/lib/db/followUpItems';
import type { FollowUpProposal } from '@/lib/db/followUpItems';
import { purgeExpiredSupersedeProposals } from '@/lib/db/supersedeProposals';
import * as splitProposals from '@/lib/db/splitProposals';
import { applySplit, listSplitReview, type SplitDraft, type SplitReviewItem } from '@/lib/split/projectSplit';
import type { SplitPayload } from '@/lib/undo/undoLog';
import {
  decideSupersedeProposal,
  listSupersedeReview,
  type SupersedeChoice,
  type SupersedeReviewItem,
} from '@/lib/blocks/supersedeReview';
import { t } from '@/lib/i18n';
import { useAiUpdatesStore } from './aiUpdatesStore';
import { useBlocksStore } from './blocksStore';
import { useFolderStore } from './folderStore';
import { useFollowUpStore } from './followUpStore';
import { useThreadsStore } from './threadsStore';
import { toast } from './toastStore';
import { buildSplitUndo, useUndoStore } from './undoStore';

// DESIGN_MCP_WRITE_ROLE §4.3 — state behind the review screen.
//
// The queue is written by a DIFFERENT process (the `spool --mcp` subprocess an AI client
// spawned), so this store never learns about a new batch by being told. It re-counts:
// once at startup and on every window focus, riding the same "coming back to the window
// is the moment to show what changed" reload App already does for threads and blocks.
//
// The count is a COUNT query, not a load — a badge needs a number, and the batches
// themselves are only read when the user opens the screen.

// 2026-08-14: the screen grew two more kinds of "AI 提的，等你过目", and they share this
// store on purpose. Each could have had its own badge, and three badges in the sidebar
// would be three things to learn — the user's question is "is anything waiting for me",
// and that has one answer. `pendingCount` is therefore the total; each kind keeps its own
// count only so the screen can render the right sections.
interface ProposalsState {
  /** Non-null only while the screen is open. */
  batches: ProposalBatch[] | null;
  /** DESIGN_PROJECT_FILES §3.4 — files an AI has asked to read. */
  fileRequests: FileAccessRequest[] | null;
  /** DESIGN_FOLLOW_UP §8.4 — lines an AI proposed for a project's follow-up list. */
  followUpProposals: FollowUpProposal[] | null;
  /** P6-3 — files an AI proposed attaching to a project, or proposed as a newer version. */
  fileProposals: FileProposal[] | null;
  /** P7-5 — an AI's 「更正 / 取代」 suggestion about two blocks; the user picks one of three. */
  supersedeProposals: SupersedeReviewItem[] | null;
  /** P9G-3 — an AI's 「把这个项目拆成几个子项目」, regrouped on the card before 「拆分」. */
  splitProposals: SplitReviewItem[] | null;
  /** P15-2 — an AI's 「把工作区连到这个文件夹」 / 「换成这几份现状文件」. */
  folderProposals: FolderProposal[] | null;
  /** Everything waiting on the user, in one number: the sidebar badge. */
  pendingCount: number;
  /** Batches past their 7 days — one line on the screen, never approvable. */
  expiredBatches: number;
  panelOpen: boolean;
  busy: boolean;
  refresh: () => Promise<void>;
  open: () => Promise<void>;
  close: () => void;
  approve: (batchId: string, keepIds?: string[]) => Promise<void>;
  reject: (batchId: string) => Promise<void>;
  clearExpired: () => Promise<void>;
  approveFiles: (requestId: string) => Promise<void>;
  rejectFiles: (requestId: string) => Promise<void>;
  approveFollowUp: (itemId: string) => Promise<void>;
  dismissFollowUp: (itemId: string) => Promise<void>;
  approveFileProposal: (id: string) => Promise<void>;
  rejectFileProposal: (id: string) => Promise<void>;
  decideSupersede: (id: string, choice: SupersedeChoice) => Promise<void>;
  approveSplit: (id: string, draft: SplitDraft) => Promise<void>;
  rejectSplit: (id: string) => Promise<void>;
  /** P15-2: the connect dialog the card opened has linked the folder — finish the card. */
  folderLinked: (id: string) => Promise<void>;
  approveFolderStateFiles: (id: string) => Promise<void>;
  rejectFolderProposal: (id: string) => Promise<void>;
}

// Everything the approved blocks touched has to be re-read: they landed through a path
// these stores were not watching, and they may be spread across several projects.
const reloadLibrary = async (): Promise<void> => {
  await useThreadsStore.getState().loadAll();
  const active = useThreadsStore.getState().activeId;
  if (active) await useBlocksStore.getState().load(active);
};

// Load everything the screen shows, in one place, so the three kinds can never be read
// from different moments in time.
const loadAll = async (): Promise<
  Pick<
    ProposalsState,
    | 'batches'
    | 'fileRequests'
    | 'followUpProposals'
    | 'fileProposals'
    | 'supersedeProposals'
    | 'splitProposals'
    | 'folderProposals'
  >
> => {
  const now = Date.now();
  const [batches, fileRequests, followUpProposals, fileProposalList, supersedeProposals, splitList, folderList] =
    await Promise.all([
      db.listPendingBatches(now),
      files.listPendingFileRequests(now),
      followUp.listFollowUpProposals(),
      fileProposals.listPendingFileProposals(now),
      listSupersedeReview(now),
      listSplitReview(now),
      folderProposals.listPendingFolderProposals(now),
    ]);
  return {
    batches,
    fileRequests,
    followUpProposals,
    fileProposals: fileProposalList,
    supersedeProposals,
    splitProposals: splitList,
    folderProposals: folderList,
  };
};

// What every act-on-something path does afterwards: re-count for the badge, re-read what
// the open screen shows, and close it once there is nothing left. The screen closes on
// "nothing waiting at all", not "no proposals left" — with three kinds sharing it, closing
// on the first empty section would hide the other two.
type Setter = (partial: Partial<ProposalsState>) => void;
const settle = async (get: () => ProposalsState, set: Setter): Promise<void> => {
  await get().refresh();
  if (!get().panelOpen) return;
  const state = await loadAll();
  set(state);
  const nothingLeft =
    state.batches!.length === 0 &&
    state.fileRequests!.length === 0 &&
    state.followUpProposals!.length === 0 &&
    state.fileProposals!.length === 0 &&
    state.supersedeProposals!.length === 0 &&
    state.splitProposals!.length === 0 &&
    state.folderProposals!.length === 0;
  if (nothingLeft) get().close();
};

export const useProposalsStore = create<ProposalsState>((set, get) => ({
  batches: null,
  fileRequests: null,
  followUpProposals: null,
  fileProposals: null,
  supersedeProposals: null,
  splitProposals: null,
  folderProposals: null,
  pendingCount: 0,
  expiredBatches: 0,
  panelOpen: false,
  busy: false,

  refresh: async () => {
    try {
      const now = Date.now();
      // P7-5: what 过期检测 used to do each time it read these — a suggestion past its 7 days
      // is a no, and leaves nothing behind.
      await purgeExpiredSupersedeProposals(now);
      const [proposals, expiredBatches, fileRequests, followUpLines, fileProposalCount, supersede, splits, folders] =
        await Promise.all([
          db.countPending(now),
          db.countExpiredBatches(now),
          files.countPendingFileRequests(now),
          followUp.countFollowUpProposals(),
          fileProposals.countPendingFileProposals(now),
          // P7-5: read, not COUNTed — whether a row still needs the user depends on the two
          // blocks (done elsewhere already = not waiting), and that rule lives in one place.
          listSupersedeReview(now),
          splitProposals.countPendingSplitProposals(now),
          folderProposals.countPendingFolderProposals(now),
        ]);
      set({
        pendingCount:
          proposals + fileRequests + followUpLines + fileProposalCount + supersede.length + splits + folders,
        expiredBatches,
      });
      // Keep an open screen honest: a second client could have queued more while the
      // user was reading.
      if (get().panelOpen) set(await loadAll());
    } catch (e) {
      // A library that predates v10 has no such tables. Nothing to show is the right
      // answer, and it must not take the sidebar down with it.
      console.warn('[proposals] refresh failed', e);
    }
  },

  open: async () => {
    set({ panelOpen: true });
    await get().refresh();
    try {
      set(await loadAll());
    } catch (e) {
      console.warn('[proposals] load failed', e);
      set({
        batches: [],
        fileRequests: [],
        followUpProposals: [],
        fileProposals: [],
        supersedeProposals: [],
        splitProposals: [],
        folderProposals: [],
      });
    }
  },

  close: () =>
    set({
      panelOpen: false,
      batches: null,
      fileRequests: null,
      followUpProposals: null,
      fileProposals: null,
      supersedeProposals: null,
      splitProposals: null,
      folderProposals: null,
    }),

  approve: async (batchId, keepIds) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const written = await db.approveBatch(batchId, keepIds);
      await reloadLibrary();
      toast.notice(t('已存入 {n} 个块', { n: written }));
    } catch (e) {
      console.error('[proposals] approve failed', e);
      toast.error(t('未能存入：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  reject: async (batchId) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await db.rejectBatch(batchId);
    } catch (e) {
      console.error('[proposals] reject failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // DESIGN_PROJECT_FILES §3.4 — the grant. It is standing, so the toast says where to take
  // it back: a permission the user cannot find again is not one they gave knowingly.
  approveFiles: async (requestId) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const granted = await files.approveFileRequest(requestId);
      // The file panel reads attachments out of blocksStore, so the ✓ has to be re-read
      // from the database or the switch the user just flipped stays off on screen.
      const active = useThreadsStore.getState().activeId;
      if (active) await useBlocksStore.getState().load(active);
      toast.notice(t('已允许 AI 读取这 {n} 个文件。你可以随时在「项目文件」下取消勾选。', { n: granted }));
    } catch (e) {
      console.error('[files] grant failed', e);
      toast.error(t('未能授权：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  rejectFiles: async (requestId) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await files.rejectFileRequest(requestId);
    } catch (e) {
      console.error('[files] refusal failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // DESIGN_FOLLOW_UP §8.4 — the 过目 gate closing, one line at a time. This click is the
  // only thing that can put a line into what Spool goes out to the web with, and it is
  // per line on purpose: the whole-brief suggestion it replaces made the user take or
  // leave a whole rewrite, and could silently overwrite one they had not read yet.
  approveFollowUp: async (itemId) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await followUp.approveFollowUpProposal(itemId);
      await useThreadsStore.getState().loadAll();
      // DISCOVERED-20261112-13: the right rail's 「跟进内容」 reads useFollowUpStore, which nothing
      // re-read — the approved line only showed up after switching projects and back.
      await useFollowUpStore.getState().refresh();
      toast.notice(t('已添加到跟进列表'));
    } catch (e) {
      console.error('[follow-up] approve failed', e);
      toast.error(t('未能保存：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  dismissFollowUp: async (itemId) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await followUp.dismissFollowUpProposal(itemId);
    } catch (e) {
      console.error('[follow-up] dismiss failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // P6-3 — the click that attaches a file an AI proposed (or puts a newer version in place of
  // an older one). What it checks and why is in lib/files/fileProposals.ts; this only says
  // what happened, in the words of the card the user just pressed.
  approveFileProposal: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const outcome = await approveFileProposalNow(id);
      if (outcome.kind === 'attached') {
        toast.notice(
          outcome.blockGone
            ? t('已添加「{name}」。原定要添加到的块已删除，已改为添加到当前项目。', { name: outcome.label })
            : outcome.movedTo !== null
              ? t('已在〈{title}〉中添加「{name}」——原定关联的块已移至该项目。', {
                  name: outcome.label,
                  title: outcome.movedTo || t('（无标题）'),
                })
              : t('已添加「{name}」。', { name: outcome.label }),
        );
      } else if (outcome.kind === 'replaced') {
        toast.notice(t('「{name}」已替换到位；旧版本「{old}」已折叠收在其下方。', { name: outcome.label, old: outcome.oldLabel }));
      } else if (outcome.kind === 'already') {
        toast.notice(t('「{name}」已在这个项目中，未重复添加。', { name: outcome.label }));
      } else if (outcome.kind === 'missing') {
        toast.error(t('找不到「{name}」了（可能已移动，或所在硬盘未连接），未添加任何文件。', { name: outcome.label }));
      } else {
        toast.notice(t('这条提议涉及的内容已不存在，已自动清除。'));
      }
    } catch (e) {
      console.error('[file-proposals] approve failed', e);
      toast.error(t('添加失败：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  rejectFileProposal: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await fileProposals.deleteFileProposal(id);
    } catch (e) {
      console.error('[file-proposals] refusal failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // P7-5 — the user's pick on an AI's 「更正 / 取代」 suggestion. Both blocks' projects are
  // re-read: the one that changed may not be the one on screen, and a correction can point
  // across projects.
  decideSupersede: async (id, choice) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const outcome = await decideSupersedeProposal(id, choice, Date.now());
      if (outcome.kind === 'occupied') {
        // The button is greyed out for this case; reaching here means the block changed
        // after the card was drawn.
        toast.error(t('较新的那个块已经指向了另一个块，而每个块只能更正一个块。'));
      } else if (outcome.kind === 'gone') {
        toast.notice(t('这条建议涉及的两个块里有一个已经没了，所以已清除。'));
      } else {
        const blocks = useBlocksStore.getState();
        for (const threadId of outcome.threadIds) {
          if (blocks.byThread[threadId]) await blocks.load(threadId);
        }
        await useThreadsStore.getState().loadAll();
      }
    } catch (e) {
      console.error('[supersede] decide failed', e);
      toast.error(t('写入失败：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // P9G-3 — the click that splits a project as the card shows it. One undo entry for all of it;
  // pushed even when the split stopped half-way, so what was done is still one ⌘Z from undone.
  approveSplit: async (id, draft) => {
    if (get().busy) return;
    set({ busy: true });
    let payload: SplitPayload | null = null;
    try {
      const outcome = await applySplit(id, draft, Date.now(), (p) => {
        payload = p;
      });
      if (outcome.kind === 'split') {
        toast.notice(t('已拆分为 {n} 个子项目。按 ⌘Z 可一次性撤销全部操作。', { n: outcome.payload.children.length }));
      } else if (outcome.kind === 'gone') {
        toast.notice(t('这条提议涉及的项目已不存在，已自动清除。'));
      } else if (outcome.kind === 'done') {
        toast.notice(t('〈{title}〉已完成，未执行拆分。请先重新打开该项目再拆分。', { title: outcome.title }));
      } else {
        toast.notice(t('所有分组里都没有块，未执行拆分。'));
      }
    } catch (e) {
      console.error('[split] failed', e);
      toast.error(t('拆分未完成：{msg}。按 ⌘Z 可撤销已移动的内容。', { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      const done = payload as SplitPayload | null;
      if (done && done.children.length > 0) {
        useUndoStore.getState().pushUndo(buildSplitUndo(done));
        // P32: or every block that moved counts as new, and each sub-project comes out with its dot lit.
        await useAiUpdatesStore.getState().carrySeen(done.originThreadId, done.children.map((c) => c.threadId));
      }
      await reloadLibrary();
      set({ busy: false });
      await settle(get, set);
    }
  },

  rejectSplit: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await splitProposals.deleteSplitProposal(id);
    } catch (e) {
      console.error('[split] refusal failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // P15-2 — the folder is already linked (the user went through the connect dialog the card opened,
  // which wrote everything it showed them). What is left is the AI's main project, and the card.
  folderLinked: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const p = await folderProposals.getPendingFolderProposal(id, Date.now());
      if (p?.primaryThreadId) await setFolderPrimary(p.workspaceId, p.primaryThreadId);
      await folderProposals.deleteFolderProposal(id);
      await useFolderStore.getState().reloadAll();
    } catch (e) {
      console.error('[folder-proposals] finish failed', e);
      toast.error(folderError(e));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  // P15-2 — 「换成这几份」 on a workspace already linked to that same folder. Read again at the click: the
  // link may have changed since the card was drawn.
  approveFolderStateFiles: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const p = await folderProposals.getPendingFolderProposal(id, Date.now());
      if (!p) {
        toast.notice(t('这条提议涉及的内容已不存在，已自动清除。'));
      } else if (p.linkedPath !== p.path) {
        toast.error(t('「{ws}」已不再关联这个文件夹，未做任何改动。', { ws: p.workspaceTitle }));
      } else {
        await setFolderStateFiles(p.workspaceId, p.stateFiles);
        if (p.primaryThreadId) await setFolderPrimary(p.workspaceId, p.primaryThreadId);
        await folderProposals.deleteFolderProposal(id);
        await useFolderStore.getState().reloadAll();
        toast.notice(t('「{ws}」的现状文件已更改。', { ws: p.workspaceTitle }));
      }
    } catch (e) {
      console.error('[folder-proposals] swap failed', e);
      toast.error(folderError(e));
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  rejectFolderProposal: async (id) => {
    if (get().busy) return;
    set({ busy: true });
    try {
      await folderProposals.deleteFolderProposal(id);
    } catch (e) {
      console.error('[folder-proposals] refusal failed', e);
    } finally {
      set({ busy: false });
      await settle(get, set);
    }
  },

  clearExpired: async () => {
    try {
      await db.purgeExpired(Date.now());
      await files.purgeExpiredFileRequests(Date.now());
      await fileProposals.purgeExpiredFileProposals(Date.now());
      await purgeExpiredSupersedeProposals(Date.now());
      await splitProposals.purgeExpiredSplitProposals(Date.now());
      await folderProposals.purgeExpiredFolderProposals(Date.now());
    } catch (e) {
      console.warn('[proposals] purge failed', e);
    }
    await get().refresh();
  },
}));
