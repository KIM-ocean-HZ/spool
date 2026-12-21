import { describe, expect, it } from 'vitest';
import { readingHeaderFor } from './readingHeader';

// P32 任务 4：长块读着读着，编号和批注跟着滚走了，不知道自己在读哪一块。
describe('readingHeaderFor', () => {
  const spans = [
    { top: 0, height: 100 },
    { top: 100, height: 2000 },
    { top: 2100, height: 100 },
  ];

  it('正在读一块、它的头已经滚出去了，才留那一行', () => {
    expect(readingHeaderFor(spans, 0)).toBeNull(); // 头还看得见
    expect(readingHeaderFor(spans, 600)).toBe(1); // 正在读它
    expect(readingHeaderFor(spans, 1960)).toBeNull(); // 只剩 140 px，不挡下一块
  });

  it('块自己那一行编号还没滚出去就不留 —— 不然上下叠着两个一样的编号', () => {
    expect(readingHeaderFor(spans, 110)).toBeNull();
    expect(readingHeaderFor(spans, 140)).toBe(1);
  });

  it('短块滚过去，一次都不留', () => {
    for (let y = 0; y <= 100; y += 5) expect(readingHeaderFor(spans.slice(0, 1), y)).toBeNull();
  });

  it('还没有块', () => expect(readingHeaderFor([], 0)).toBeNull());
});
