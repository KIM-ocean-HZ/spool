import { describe, expect, it } from 'vitest';
import { findKey, nextInBoxes, nextInText, placeInBoxes } from './findKey';

// P32 任务 7：⌘F 先在当前项目里找，再按一次去全库；正在编辑一块时，查的是这一块的字。

describe('findKey', () => {
  it('先当前项目，再按一次去全库；没开项目就是全库；正在选字时不抢这个键', () => {
    expect(findKey({ activeId: 't1', findThreadId: null, composing: false })).toBe('project');
    expect(findKey({ activeId: 't1', findThreadId: 't1', composing: false })).toBe('library');
    expect(findKey({ activeId: null, findThreadId: null, composing: false })).toBe('library');
    expect(findKey({ activeId: 't1', findThreadId: null, composing: true })).toBe('none');
  });

  it('查找还挂在别的项目上，不算这个项目已经开着', () => {
    expect(findKey({ activeId: 't1', findThreadId: 't2', composing: false })).toBe('project');
  });
});

describe('nextInText', () => {
  it('往下找，到头了绕回来', () => {
    expect(nextInText('截止……截止', '截止', 2, 1)).toEqual({ start: 4, end: 6 });
    expect(nextInText('截止……截止', '截止', 6, 1)).toEqual({ start: 0, end: 2 }); // 绕回来
    expect(nextInText('没有', '截止', 0, 1)).toBeNull();
  });

  it('往上找，到头了绕到最后', () => {
    expect(nextInText('截止……截止', '截止', 4, -1)).toEqual({ start: 0, end: 2 });
    expect(nextInText('截止……截止', '截止', 0, -1)).toEqual({ start: 4, end: 6 });
  });

  it('和时间线上同一套规矩：几个词分开找，英文不从词的中间对上，什么都没输就什么都没有', () => {
    expect(nextInText('先写推荐信，再看截止', '推荐信 截止', 5, 1)).toEqual({ start: 8, end: 10 });
    expect(nextInText('maintain the AI note', 'ai', 0, 1)).toEqual({ start: 13, end: 15 });
    expect(nextInText('随便什么字', '   ', 0, 1)).toBeNull();
  });
});

describe('面板里从上往下好几个输入框', () => {
  // 正文、图片说明、图片下面的字、批注。
  const texts = ['截止是周五', '海报截止图', '没有这个词', '批注：截止、截止'];

  it('一格找完去下一格，最后一格之后回到第一格', () => {
    let at = nextInBoxes(texts, '截止', null, 1);
    const seen = [at];
    for (let k = 0; k < 4; k++) seen.push((at = nextInBoxes(texts, '截止', at, 1)));
    expect(seen).toEqual([
      { box: 0, start: 0, end: 2 },
      { box: 1, start: 2, end: 4 },
      { box: 3, start: 3, end: 5 },
      { box: 3, start: 6, end: 8 },
      { box: 0, start: 0, end: 2 },
    ]);
  });

  it('往回走是反过来的同一串', () => {
    let at = nextInBoxes(texts, '截止', { box: 0, start: 0, end: 2 }, -1);
    expect(at).toEqual({ box: 3, start: 6, end: 8 });
    at = nextInBoxes(texts, '截止', at, -1);
    at = nextInBoxes(texts, '截止', at, -1);
    expect(at).toEqual({ box: 1, start: 2, end: 4 });
  });

  it('从光标那儿往下找，不从头找', () => {
    expect(nextInBoxes(texts, '截止', { box: 2, start: 3, end: 3 }, 1)).toEqual({ box: 3, start: 3, end: 5 });
  });

  it('只有一处：再按还是它；一处都没有是 null', () => {
    expect(nextInBoxes(['只有一处截止', ''], '截止', { box: 0, start: 4, end: 6 }, 1)).toEqual({ box: 0, start: 4, end: 6 });
    expect(nextInBoxes(['', ''], '截止', null, 1)).toBeNull();
  });

  it('第几处 = 光标走过了几处', () => {
    expect(placeInBoxes(texts, '截止', null)).toEqual({ i: 0, n: 4 });
    expect(placeInBoxes(texts, '截止', { box: 3, start: 3, end: 5 })).toEqual({ i: 3, n: 4 });
    expect(placeInBoxes(texts, '截止', { box: 2, start: 1, end: 1 })).toEqual({ i: 2, n: 4 });
    expect(placeInBoxes(['没有'], '截止', { box: 0, start: 0, end: 0 })).toEqual({ i: 0, n: 0 });
  });
});
