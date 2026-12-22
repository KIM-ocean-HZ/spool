import { beforeEach, describe, expect, it } from 'vitest';
import type { Block } from '@/lib/db/blocks';
import type { Thread } from '@/lib/db/threads';
import type { Workspace } from '@/lib/db/workspaces';
import { buildHitOffsets, type BlockHit } from '@/lib/search/query';
import { useBlocksStore } from './blocksStore';
import { findPosition, pressFind, useSearchStore } from './searchStore';
import { useThreadsStore } from './threadsStore';
import { useWorkspacesStore } from './workspacesStore';

// P1B A3 (HANDOFF §9.1 #4, Ocean: 「进入项目后的查找……应该显示单个项目范围内的查找，不应该有
// 块内查找这个功能」). The find bar finds in the open project: one count, 「本项目 第 i / N 处」,
// and ↵ walks every match of the project in timeline order — never into another project.

const hit = (blockId: string, hits: number): BlockHit => ({
  blockId,
  threadId: 't1',
  field: 'content',
  snippet: [],
  hitOffsets: Array.from({ length: hits }, (_, i) => ({
    field: 'content' as const,
    start: i,
    end: i + 1,
  })),
  missingTerms: [],
});

describe('findPosition', () => {
  it('counts 处 across every block of the project, not just the one the find is on', () => {
    expect(findPosition([hit('b1', 2), hit('b2', 3)], 'b2', 1)).toEqual({ i: 4, n: 5 });
    expect(findPosition([hit('b1', 2), hit('b2', 3)], 'b1', 0)).toEqual({ i: 1, n: 5 });
  });

  it('is 0 of 0 when nothing matches', () => {
    expect(findPosition([], 'b1', 0)).toEqual({ i: 0, n: 0 });
  });
});

const block = (id: string, threadId: string, content: string, annotation: string | null = null) =>
  ({ id, threadId, content, annotation }) as Block;

describe('stepping through the project (searchStore)', () => {
  // Timeline order is the order the feed holds them in: b1, b2, b3. b2 has no match.
  const t1 = [
    block('b1', 't1', 'apple and apple'),
    block('b2', 't1', 'nothing here'),
    block('b3', 't1', 'one apple', 'apple note'),
  ];
  const other = [block('x1', 't2', 'apple elsewhere')];
  const at = (): [string | null, number] => {
    const s = useSearchStore.getState();
    return [s.activeNavigationBlockId, s.activeHitIndex];
  };

  beforeEach(() => {
    useBlocksStore.setState({ byThread: { t1, t2: other } });
    useThreadsStore.setState({ activeId: 't1' });
    // As a search result lands: on b1, with b1's own offsets for the query.
    useSearchStore
      .getState()
      .startNavigation('b1', buildHitOffsets(t1[0]!.content, null, 'apple'), 'apple', 't1');
  });

  it('walks every match in timeline order and wraps from the last back to the first', () => {
    const { nextHit } = useSearchStore.getState();
    const seen: [string | null, number][] = [at()];
    for (let k = 0; k < 4; k++) {
      nextHit();
      seen.push(at());
    }
    expect(seen).toEqual([
      ['b1', 0],
      ['b1', 1],
      ['b3', 0], // b2 has no match — skipped
      ['b3', 1], // the annotation's match comes after the content's
      ['b1', 0], // wrapped; ⛔ never x1, which is in another project
    ]);
  });

  it('goes backwards the same way, landing on a block’s last match', () => {
    const { prevHit } = useSearchStore.getState();
    prevHit();
    expect(at()).toEqual(['b3', 1]);
    prevHit();
    expect(at()).toEqual(['b3', 0]);
    prevHit();
    expect(at()).toEqual(['b1', 1]);
  });

  it('re-finds over the whole project when the word changes, not just this block', () => {
    useSearchStore.getState().setNavigationQuery('note');
    expect(at()).toEqual(['b3', 0]);
    expect(useSearchStore.getState().activeHits).toEqual(
      buildHitOffsets(t1[2]!.content, t1[2]!.annotation, 'note'),
    );
  });

  it('stays on the block it is on while that block still matches the new word', () => {
    useSearchStore.getState().setNavigationQuery('and');
    expect(at()).toEqual(['b1', 0]);
  });

  it('keeps the bar open with nothing to step to when the project has no match', () => {
    useSearchStore.getState().setNavigationQuery('elsewhere');
    expect(at()).toEqual(['b1', 0]);
    expect(useSearchStore.getState().activeHits).toEqual([]);
    useSearchStore.getState().nextHit();
    expect(at()).toEqual(['b1', 0]);
  });

  // P32 任务 2（第 32 条：旧高亮留在别的项目）—— 换了项目，查找就停。以前只是「⌘G 不跳出去」，
  // 查找本身还挂着：换到别的项目，右边的刻度照样按上一个项目的词亮着。
  it('stops when another project opens, and ⌘G there starts nothing', () => {
    useThreadsStore.setState({ activeId: 't2' });
    useSearchStore.getState().nextHit();
    useSearchStore.getState().nextHit();
    expect(at()).toEqual([null, 0]);
    expect(useSearchStore.getState().activeQuery).toBe('');
  });

  it('换到别的项目就停；从结果跳过去的那一次不停', () => {
    const s = () => useSearchStore.getState();
    s().startNavigation('b1', [], '截止', 't1');
    useThreadsStore.setState({ activeId: 't2' });
    expect(s().activeNavigationBlockId).toBeNull();
    s().startNavigation('b9', [], '截止', 't3');
    useThreadsStore.setState({ activeId: 't3' });
    expect(s().activeNavigationBlockId).toBe('b9');
  });

  // P32-6：全库里靠项目名对上的结果，点进来之后还得是同一批块 —— 不然点中的那一块不在列表里。
  it('搜索词写在项目名或工作区名里也算，和全库搜索一样', () => {
    useThreadsStore.setState({
      threadsByWorkspace: { w: [{ id: 't1', workspaceId: 'w', title: 'Pie plans' } as Thread] },
    });
    useWorkspacesStore.setState({ workspaces: [{ id: 'w', title: 'Kitchen' } as Workspace] });
    useSearchStore.getState().startNavigation('b3', [], 'kitchen pie note', 't1');
    useSearchStore.getState().nextHit();
    expect(at()).toEqual(['b3', 0]);
    expect(useSearchStore.getState().activeHits).toEqual([{ field: 'annotation', start: 6, end: 10 }]);
  });

  it('同一个项目里别的东西变了，查找照旧', () => {
    useThreadsStore.setState({ captureTargetId: 't2' });
    expect(at()).toEqual(['b1', 0]);
  });
});

// P32 任务 7：⌘F 先查当前项目，再按一次查全库；正在编辑一块时，查的是这一块的字。
describe('⌘F', () => {
  const s = () => useSearchStore.getState();
  const press = (over: Partial<Parameters<typeof pressFind>[0]> = {}) =>
    pressFind({ composing: false, selected: '', barShown: s().findThreadId !== null, covered: false, ...over });
  const t1 = [
    block('b1', 't1', '第一块，截止是周五'),
    block('b2', 't1', '第二块，什么都没有'),
    block('b3', 't1', '第三块，截止改了，截止是周日'),
    block('b4', 't1', '第四块，也写着截止'),
  ];

  beforeEach(() => {
    s().clearNavigation();
    s().closeSearch();
    useBlocksStore.setState({ byThread: { t1, t2: [block('x1', 't2', '别的项目，截止')] } });
    useThreadsStore.setState({ activeId: 't1', pinnedView: null });
  });

  it('开在当前项目里；换到别的项目就停', () => {
    s().openFind('t1', '截止');
    expect(s().findThreadId).toBe('t1');
    expect(s().activeQuery).toBe('截止');
    useThreadsStore.setState({ activeId: 't2' });
    expect(s().findThreadId).toBeNull();
  });

  it('按一次在项目里找，再按一次带着这个词去查全库', () => {
    expect(press({ selected: '截止' })).toBe('project');
    expect([s().findThreadId, s().open]).toEqual(['t1', false]);
    expect(press()).toBe('library');
    expect([s().open, s().query]).toEqual([true, '截止']);
  });

  it('没开项目、项目被别的页面或对话框盖着：按一次就是全库', () => {
    useThreadsStore.setState({ activeId: null });
    expect(press({ selected: '截止' })).toBe('library');
    expect([s().findThreadId, s().open, s().query]).toEqual([null, true, '截止']);
    s().closeSearch();
    useThreadsStore.setState({ activeId: 't1', pinnedView: 'board' });
    expect(press()).toBe('library');
    s().closeSearch();
    useThreadsStore.setState({ pinnedView: null });
    expect(press({ covered: true })).toBe('library');
    expect(s().findThreadId).toBeNull();
  });

  it('正在选字：什么都不动', () => {
    expect(press({ composing: true, selected: '截止' })).toBe('none');
    expect([s().findThreadId, s().open]).toEqual([null, false]);
  });

  it('查找条开着，又划了另一个词：先在项目里找这个新词', () => {
    press({ selected: '截止' });
    expect(press({ selected: '周五' })).toBe('project');
    expect([s().activeQuery, s().open]).toEqual(['周五', false]);
    expect(press({ selected: '周五' })).toBe('library');
    expect(s().query).toBe('周五');
  });

  it('查找还开着，但翻到了别的页签：按一次把查找条叫回来，词和停在哪都还在', () => {
    press({ selected: '截止' });
    s().nextHit();
    s().nextHit();
    expect(press({ barShown: false })).toBe('project');
    expect([s().activeQuery, s().activeNavigationBlockId, s().open]).toEqual(['截止', 'b3', false]);
  });

  it('还没停在哪一块：从正在看的那一块往下找，下面没有了从头来', () => {
    s().openFind('t1');
    s().setNavigationQuery('截止', 'b2');
    expect([s().activeNavigationBlockId, s().activeHitIndex]).toEqual(['b3', 0]);
    s().openFind('t1', '周五');
    expect(s().activeNavigationBlockId).toBeNull(); // 新开的一次，不接着上一次停的地方
    s().setNavigationQuery('周五', 'b4');
    expect(s().activeNavigationBlockId).toBe('b1');
  });

  it('正在看的那一块自己就有：停在它上面，不往下跳', () => {
    s().openFind('t1');
    s().setNavigationQuery('截止', 'b3');
    expect(s().activeNavigationBlockId).toBe('b3');
    expect(s().activeHits).toHaveLength(2);
  });

  it('一处都没停过就按 Enter：从第一处开始', () => {
    s().openFind('t1', '截止');
    s().nextHit();
    expect([s().activeNavigationBlockId, s().activeHitIndex]).toEqual(['b1', 0]);
  });

  // 找到、改掉、按 Enter 去下一处 —— 改完这一块里已经没有这个词了。
  it('停着的那一块改过之后，标记重新算；没有这个词了，下一处从它下面接着找', () => {
    s().openFind('t1', '截止');
    s().setNavigationQuery('截止', 'b3');
    const edit = (content: string) =>
      useBlocksStore.setState({ byThread: { t1: t1.map((b) => (b.id === 'b3' ? { ...b, content } : b)) } });
    edit('前面加了几个字。第三块，截止改了，截止是周日');
    expect(s().activeHits.map((h) => h.start)).toEqual([12, 17]);
    edit('第三块，全改掉了');
    expect(s().activeHits).toEqual([]);
    s().nextHit();
    expect(s().activeNavigationBlockId).toBe('b4');
  });
});

describe('正在编辑一块时的查找', () => {
  const s = () => useSearchStore.getState();
  const place = () => {
    const at = s().editor?.at;
    return at ? [at.box, at.start, at.end] : null;
  };
  const t1 = [
    block('b1', 't1', '第一块，截止是周五'),
    block('b3', 't1', '截止改了，截止是周日', '截止的批注'),
  ];
  const texts = ['截止改了，截止是周日', '截止的批注'];

  beforeEach(() => {
    s().leaveEditor('b3');
    s().clearNavigation();
    useBlocksStore.setState({ byThread: { t1 } });
    useThreadsStore.setState({ activeId: 't1', pinnedView: null });
    s().openFind('t1');
    s().setEditor('b3', texts);
  });

  it('Enter 在这一块的几个输入框里走，⛔ 不走到别的块去', () => {
    s().setNavigationQuery('截止');
    expect(place()).toEqual([0, 0, 2]);
    const seen = [];
    for (let k = 0; k < 3; k++) {
      s().nextHit();
      seen.push(place());
    }
    expect(seen).toEqual([[0, 5, 7], [1, 0, 2], [0, 0, 2]]);
    s().prevHit();
    expect(place()).toEqual([1, 0, 2]);
    expect(s().activeNavigationBlockId).toBeNull();
  });

  it('从光标那儿开始找；词接着往下打，停的地方不动', () => {
    s().moveCaret({ box: 0, start: 3, end: 3 });
    s().setNavigationQuery('截');
    expect(place()).toEqual([0, 5, 6]);
    s().setNavigationQuery('截止');
    expect(place()).toEqual([0, 5, 7]);
  });

  // 面板一打开，眼前是正文开头，光标却在正文末尾：第一处该是正文里的，不是批注里的。
  it('光标还在一格的最末尾：往下从头找，往上才从光标找', () => {
    const end = texts[0]!.length;
    s().moveCaret({ box: 0, start: end, end });
    s().setNavigationQuery('截止');
    expect(place()).toEqual([0, 0, 2]);
    s().moveCaret({ box: 0, start: end, end });
    s().prevHit();
    expect(place()).toEqual([0, 5, 7]);
  });

  it('没有这个词：光标不动', () => {
    s().moveCaret({ box: 0, start: 3, end: 3 });
    s().setNavigationQuery('不存在的词');
    expect(place()).toEqual([0, 3, 3]);
  });

  it('面板关了：回到整个项目，停在刚编辑的这一块的同一处', () => {
    s().setNavigationQuery('截止');
    s().nextHit();
    s().leaveEditor('b3');
    expect(s().editor).toBeNull();
    expect([s().activeNavigationBlockId, s().activeHitIndex, s().activeHits.length]).toEqual(['b3', 1, 3]);
  });

  it('面板关了，这一块里没有这个词：原来停在哪还停在哪', () => {
    s().leaveEditor('b3');
    s().setNavigationQuery('周五');
    s().setEditor('b3', texts);
    s().leaveEditor('b3');
    expect(s().activeNavigationBlockId).toBe('b1');
  });
});
