import { create } from 'zustand';
import type { Block } from '@/lib/db/blocks';
import { findKey, nextInBoxes, placeInBoxes, type EditorPlace, type FindKey } from '@/lib/search/findKey';
import { hitsInBlocks, search } from '@/lib/search/query';
import type { BlockHit, HitOffset, SearchHit } from '@/lib/search/query';
import { useBlocksStore } from './blocksStore';
import { selectThreadById, useThreadsStore } from './threadsStore';
import { useWorkspacesStore } from './workspacesStore';

// How long a navigated-to block keeps its highlight. Slightly longer than the
// .flash CSS animation (900ms) so the class isn't pulled mid-animation.
const HIGHLIGHT_MS = 1200;

interface SearchState {
  open: boolean;
  query: string;
  results: SearchHit[];
  loading: boolean;
  error: string | null;
  // The block a search result navigated to — BlockFeed scrolls to it and BlockItem
  // flashes it. Self-clears after HIGHLIGHT_MS.
  highlightBlockId: string | null;

  // v2.9 §9.10 / §19.17: find-bar state. `findThreadId` set = the find bar is open at the top of
  // that project's LogView (P32-7: by ⌘F, or by a search result). `activeNavigationBlockId` is
  // the block the find is on — null until it has landed on one; BlockItem force-expands that
  // block + wraps every hit position in <mark>.
  // P1B A3 (HANDOFF §9.1 #4): the bar finds in THIS PROJECT — ↵ / ⌘G / ▲▼ walk every match
  // in the open project in timeline order and never leave it. The match list is derived on
  // demand (`hitsInBlocks` over the project's blocks + `activeQuery`), never stored.
  // ⭐ 2026-08-27 起**只有** ✕ 和 Esc 关得掉它（Ocean:「不能长期显示，点击外面就会消失」）——
  // 原来点外面、或者滚开一段就会自动清掉，那两条已经删了，见 BlockItem 里的说明。
  activeNavigationBlockId: string | null;
  /** 正在哪个项目里查找。换到别的项目，查找就停（见文件末尾那条订阅）。 */
  findThreadId: string | null;
  /** 每开一次查找加一：查找条照着它把光标拿过来，项目页照着它翻回看得见块的那一页。 */
  findTick: number;
  /** 查找条开着、又正在编辑一块：查的是编辑面板里现在的字（没点「完成」的也算），不是整个项目。
   *  `texts` = 面板里的输入框，从上往下。`at` = 光标在哪；`found` = 是查找停在那儿的，不是人点的。 */
  editor: {
    blockId: string;
    texts: string[];
    at: (EditorPlace & { found: boolean }) | null;
  } | null;
  activeHits: HitOffset[];
  activeHitIndex: number;
  // The query the find bar is finding — the one that triggered navigation, then whatever the
  // user types into the bar.
  activeQuery: string;
  // Bumps on every hit advance — used by BlockItem's scroll-active-into-view
  // effect so the same-index wrap-around still re-scrolls.
  flashTick: number;
  // The last search's query, kept after the overlay closes (which wipes `query`) — the ↵
  // path into a result still needs it (useSearch).
  navQuery: string;

  // `seed` 预填搜索词（⌘F 划词查找 —— 见 lib/search/selection.ts）。不传就是原来那样，
  // 开一个空的。
  openSearch: (seed?: string) => void;
  closeSearch: () => void;
  setQuery: (q: string) => void;
  runSearch: () => Promise<void>;
  highlight: (blockId: string) => void;
  /** `threadId` = 目标块所在的项目，不一定是现在开着的那个（从结果跳过去时，项目还没换）。 */
  startNavigation: (blockId: string, hits: HitOffset[], query: string, threadId: string) => void;
  /** 在这个项目里查找（⌘F）。`seed` = 划中的词。已经开着、又没有新词，就只是把查找条叫回来。 */
  openFind: (threadId: string, seed?: string) => void;
  // Live edit of the find bar's query: re-finds in the whole project, not just this block.
  // `from` = the block being read — where to look from while the find is on no block yet.
  setNavigationQuery: (query: string, from?: string | null) => void;
  clearNavigation: () => void;
  /** 编辑面板（EditorFind）报上来的：面板里现在的字、光标动了、面板关了。 */
  setEditor: (blockId: string, texts: string[]) => void;
  moveCaret: (at: EditorPlace) => void;
  leaveEditor: (blockId: string) => void;
  nextHit: () => void;
  prevHit: () => void;
  // Jump straight to a chosen matching block of this project (the find bar's list, the
  // scale rail). No-op if the block has no match.
  jumpToResult: (blockId: string) => void;
}

/** 查找条上那唯一一个数：「本项目 第 i / N 处」（P1B A3）。
 *
 *  ⚠️ 处 ≠ 块：`hitOffsets` 是一块里**两个字段合起来**的每一处（正文在前、批注在后）——
 *  ▲▼ 就是按它一处一处走的，所以数它才和按回车的次数对得上。
 *  `i` 从 1 起；目标块不在命中里时是 0。⚠️ 纯函数、⛔ 不进 store：它是命中列表的算术，
 *  存一份就要跟着列表更新，两个数就是这么开始各说各话的。 */
export const findPosition = (
  hits: readonly BlockHit[],
  blockId: string | null,
  hitIndex: number,
): { i: number; n: number } => {
  let i = 0;
  let n = 0;
  for (const h of hits) {
    if (h.blockId === blockId) i = n + Math.min(hitIndex, h.hitOffsets.length - 1) + 1;
    n += h.hitOffsets.length;
  }
  return { i, n };
};

/** 这个项目的名字和它工作区的名字：搜索词写在名字里也算（`hitsInBlocks`）。
 *  ⚠️ 查找条、滑槽、▲▼ 三处都要带上，少一处就各数各的。 */
export const namesOf = (threadId: string): string[] => {
  const thread = selectThreadById(threadId)(useThreadsStore.getState());
  const workspace = useWorkspacesStore.getState().workspaces.find((w) => w.id === thread?.workspaceId);
  return [thread?.title ?? '', workspace?.title ?? ''];
};

export const useSearchStore = create<SearchState>((set, get) => {
  // The project being searched: its blocks (timeline order, as the feed draws them) and every
  // match in them. ⚠️ Null unless it is the project on screen: a ⌘G pressed while another
  // project is open must not quietly start a find over there.
  const project = (): { blocks: Block[]; hits: BlockHit[] } | null => {
    const threadId = get().findThreadId;
    if (threadId === null || threadId !== useThreadsStore.getState().activeId) return null;
    const blocks = useBlocksStore.getState().byThread[threadId];
    if (!blocks) return null;
    return { blocks, hits: hitsInBlocks(blocks, get().activeQuery, namesOf(threadId)) };
  };

  // The first matching block below (dir=1) / above (dir=-1) `from`, wrapping past the end. `from`
  // need not match itself — it may have just been edited so that it no longer does — and null
  // means from the very top (bottom).
  const nextBlock = (
    { blocks, hits }: { blocks: Block[]; hits: BlockHit[] },
    from: string | null,
    dir: 1 | -1,
  ): BlockHit | undefined => {
    const at = new Map(blocks.map((b, i) => [b.id, i]));
    const here = at.get(from ?? '') ?? (dir > 0 ? -1 : blocks.length);
    const ahead = dir > 0 ? hits : [...hits].reverse();
    return ahead.find((h) => (at.get(h.blockId)! - here) * dir > 0) ?? ahead[0];
  };

  // Land the find on `hit` at `hitIndex` and flash its block into view (BlockFeed scrolls to
  // the highlight — and widens its tail window to reach it). Same project, always.
  const goToHit = (hit: BlockHit, hitIndex: number): void => {
    set((s) => ({
      activeNavigationBlockId: hit.blockId,
      activeHits: hit.hitOffsets,
      activeHitIndex: hitIndex,
      flashTick: s.flashTick + 1,
    }));
    get().highlight(hit.blockId);
  };

  // Step into the next (dir=1) / previous (dir=-1) matching block of the project, wrapping
  // from the last to the first. Forward → land on its first match; backward → its last.
  const advanceBlock = (dir: 1 | -1): void => {
    const p = project();
    const next = p && nextBlock(p, get().activeNavigationBlockId, dir);
    if (next) goToHit(next, dir > 0 ? 0 : next.hitOffsets.length - 1);
  };

  /** 正在编辑：在面板里从 `from` 走到下一处（上一处）。一处都没有就不动。
   *  ⚠️ 光标还在一格的最末尾，往下就从头找：面板一打开，光标在正文末尾、眼前却是正文开头，照光标
   *  找的话第一处会是批注里的。 */
  const stepInEditor = (from: EditorPlace | null, dir: 1 | -1): void => {
    const { editor, activeQuery } = get();
    if (!editor) return;
    const atEnd = from !== null && !editor.at?.found && from.start === editor.texts[from.box]?.length;
    const at = nextInBoxes(editor.texts, activeQuery, dir > 0 && atEnd ? null : from, dir);
    if (at) set({ editor: { ...editor, at: { ...at, found: true } } });
  };

  return {
  open: false,
  query: '',
  results: [],
  loading: false,
  error: null,
  highlightBlockId: null,
  activeNavigationBlockId: null,
  findThreadId: null,
  findTick: 0,
  editor: null,
  activeHits: [],
  activeHitIndex: 0,
  activeQuery: '',
  flashTick: 0,
  navQuery: '',

  // ⚠️ 没有 seed 的时候**不碰** query：closeSearch 已经把它清空了，这里再写一次空串会把
  // 「⌘F 之前先划了词」那一路也一起抹掉（两者在同一批 set 里）。
  openSearch: (seed) => set(seed ? { open: true, query: seed } : { open: true }),

  // Clear the query/results on close so the next open starts fresh.
  closeSearch: () => set({ open: false, query: '', results: [], error: null, loading: false }),

  setQuery: (q) => set({ query: q }),

  runSearch: async () => {
    const q = get().query.trim();
    if (!q) {
      set({ results: [], loading: false, error: null });
      return;
    }
    set({ loading: true, error: null });
    try {
      const results = await search(q);
      // navQuery survives closeSearch — see its declaration.
      set({ results, navQuery: q, loading: false });
    } catch (e) {
      console.error('[search] query failed', e);
      set({ error: e instanceof Error ? e.message : String(e), results: [], loading: false });
    }
  },

  highlight: (blockId) => {
    set({ highlightBlockId: blockId });
    setTimeout(() => {
      if (get().highlightBlockId === blockId) set({ highlightBlockId: null });
    }, HIGHLIGHT_MS);
  },

  startNavigation: (blockId, hits, query, threadId) =>
    set((s) => ({
      activeNavigationBlockId: blockId,
      findThreadId: threadId,
      findTick: s.findTick + 1,
      activeHits: hits,
      activeHitIndex: 0,
      activeQuery: query,
      flashTick: s.flashTick + 1,
    })),

  openFind: (threadId, seed = '') =>
    set((s) =>
      seed || s.findThreadId !== threadId
        ? {
            findThreadId: threadId,
            findTick: s.findTick + 1,
            activeNavigationBlockId: null,
            activeHits: [],
            activeHitIndex: 0,
            activeQuery: seed,
          }
        : { findTick: s.findTick + 1 },
    ),

  // Typing in the bar re-finds in the whole project. The find stays on the block it is on
  // while that block still matches; otherwise it moves to the next match below it in the
  // timeline (from the top when there is none below).
  setNavigationQuery: (query, from = null) => {
    set({ activeQuery: query });
    const { editor } = get();
    if (editor) {
      // From where the current place starts, not where it ends: a longer word may still be here.
      stepInEditor(editor.at && { ...editor.at, end: editor.at.start }, 1);
      return;
    }
    const p = project();
    if (!p) return;
    const target = get().activeNavigationBlockId ?? from;
    const own = p.hits.find((h) => h.blockId === target);
    if (own) {
      set((s) => ({
        activeNavigationBlockId: own.blockId,
        activeHits: own.hitOffsets,
        activeHitIndex: 0,
        flashTick: s.flashTick + 1,
      }));
      return;
    }
    const next = nextBlock(p, target, 1);
    if (next) goToHit(next, 0);
    else set((s) => ({ activeHits: [], activeHitIndex: 0, flashTick: s.flashTick + 1 }));
  },

  clearNavigation: () =>
    set({
      activeNavigationBlockId: null,
      findThreadId: null,
      activeHits: [],
      activeHitIndex: 0,
      activeQuery: '',
    }),

  // Step to the next match: within the current block until its last hit, then on into the
  // next matching block of this project.
  nextHit: () => {
    const s = get();
    if (s.editor) {
      stepInEditor(s.editor.at, 1);
    } else if (s.activeHitIndex < s.activeHits.length - 1) {
      set({ activeHitIndex: s.activeHitIndex + 1, flashTick: s.flashTick + 1 });
    } else {
      advanceBlock(1);
    }
  },

  // Step to the previous match: backward within the block to its first hit, then into the
  // previous matching block of this project (landing on that block's last hit).
  prevHit: () => {
    const s = get();
    if (s.editor) {
      stepInEditor(s.editor.at, -1);
    } else if (s.activeHitIndex > 0) {
      set({ activeHitIndex: s.activeHitIndex - 1, flashTick: s.flashTick + 1 });
    } else {
      advanceBlock(-1);
    }
  },

  jumpToResult: (blockId) => {
    const hit = project()?.hits.find((h) => h.blockId === blockId);
    if (hit) goToHit(hit, 0);
  },

  setEditor: (blockId, texts) =>
    set((s) => ({
      editor: { blockId, texts, at: s.editor?.blockId === blockId ? s.editor.at : null },
    })),

  moveCaret: (to) => {
    const { editor } = get();
    const at = editor?.at;
    if (!editor || (at?.box === to.box && at.start === to.start && at.end === to.end)) return;
    set({ editor: { ...editor, at: { ...to, found: false } } });
  },

  // 查找条还开着的话，回到整个项目：停在刚编辑的这一块、同一处上（这一块里没有这个词就不挪）。
  leaveEditor: (blockId) => {
    const { editor, activeQuery } = get();
    if (editor?.blockId !== blockId) return;
    set({ editor: null });
    const own = project()?.hits.find((h) => h.blockId === blockId);
    if (!own) return;
    const { i } = placeInBoxes(editor.texts, activeQuery, editor.at);
    set((s) => ({
      activeNavigationBlockId: blockId,
      activeHits: own.hitOffsets,
      activeHitIndex: Math.min(Math.max(i - 1, 0), own.hitOffsets.length - 1),
      flashTick: s.flashTick + 1,
    }));
  },
  };
});

/** ⌘F（P32 任务 7）：先在眼前的项目里找；查找条已经开着，再按一次就带着这个词去查全库。
 *  `selected` = 划中的词；`barShown` = 查找条现在看得见（换到别的页签它就不在了）；`covered` = 项目
 *  被对话框盖着，全库搜索自己也算。还回去了哪 —— 'none' 的时候这个键不归我们。 */
export const pressFind = (key: {
  composing: boolean;
  selected: string;
  barShown: boolean;
  covered: boolean;
}): FindKey => {
  const { activeId, pinnedView } = useThreadsStore.getState();
  const { findThreadId, activeQuery, openFind, openSearch } = useSearchStore.getState();
  // 又划了另一个词，就是新的一次查找：还是先在这个项目里找。
  const again = key.barShown && (key.selected === '' || key.selected === activeQuery.trim());
  const to = findKey({
    activeId: pinnedView !== null || key.covered ? null : activeId,
    findThreadId: again ? findThreadId : null,
    composing: key.composing,
  });
  if (to === 'project') openFind(activeId!, key.selected);
  else if (to === 'library') openSearch(key.selected || (again ? activeQuery.trim() : ''));
  return to;
};

// P32 任务 2（第 32 条：旧高亮留在别的项目）：换到别的项目，查找就停。
// ⚠️ 从搜索结果跳到另一个项目那一次不能停：点结果时 `startNavigation` 先跑，`findThreadId` 已经是
//    新项目，`activeId` 随后才换过来 —— 两个对得上，就不清。按 ↵ 那条路反过来，先换项目再开始查找，
//    清掉的是上一次的，也对。
// ⚠️ 没有项目开着（`activeId` 是 null）不算换到别的项目。
useThreadsStore.subscribe((now, before) => {
  if (now.activeId === null || now.activeId === before.activeId) return;
  const { findThreadId, clearNavigation } = useSearchStore.getState();
  if (findThreadId !== null && findThreadId !== now.activeId) clearNavigation();
});

// 块的字变了（编辑完、AI 写回），查找停着的那一块重新算一遍有哪几处 —— 不然黄色标记还画在改之前的
// 位置上。⛔ 不滚动、不闪：这不是走到下一处。
useBlocksStore.subscribe((now, before) => {
  const s = useSearchStore.getState();
  if (s.findThreadId === null || s.activeNavigationBlockId === null) return;
  const blocks = now.byThread[s.findThreadId];
  if (blocks === before.byThread[s.findThreadId]) return;
  const hits = hitsInBlocks(blocks ?? [], s.activeQuery, namesOf(s.findThreadId));
  const activeHits = hits.find((h) => h.blockId === s.activeNavigationBlockId)?.hitOffsets ?? [];
  useSearchStore.setState({
    activeHits,
    activeHitIndex: Math.min(s.activeHitIndex, Math.max(0, activeHits.length - 1)),
  });
});
