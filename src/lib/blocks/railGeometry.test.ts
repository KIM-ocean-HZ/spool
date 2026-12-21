import { describe, expect, it } from 'vitest';
import {
  contentYAtIndex,
  focusLineAt,
  indexAtContentY,
  landingTop,
  railIndexAt,
  railLayout,
  scrollTopForFocus,
} from './railGeometry';

// P32 任务 1：滑槽的尺子。四条都是任务书里的；「内容和第几块」那一条是补的，它是另外两把尺子
// 之间的那一环。
describe('阅读线：平时在屏幕正中，到头尾滑向边上', () => {
  it('头、中、尾', () => {
    expect(focusLineAt(0, 800, 5000)).toBe(0);
    expect(focusLineAt(2000, 800, 5000)).toBe(2400);
    expect(focusLineAt(4200, 800, 5000)).toBe(5000);
  });

  it('一屏装得下时停在内容正中', () => expect(focusLineAt(0, 800, 600)).toBe(300));

  it('来回换算不走样', () => {
    for (const s of [0, 200, 400, 2000, 3800, 4200]) {
      expect(Math.abs(scrollTopForFocus(focusLineAt(s, 800, 5000), 800, 5000) - s)).toBeLessThan(0.5);
    }
  });

  it('只比一屏多一点的项目，来回换算也不走样', () => {
    for (const s of [0, 60, 150, 300]) {
      expect(Math.abs(scrollTopForFocus(focusLineAt(s, 800, 1100), 800, 1100) - s)).toBeLessThan(0.5);
    }
  });
});

describe('内容里的位置和「第几块、读到几成」互换', () => {
  // 两块之间有 16 px 空：空的那一截算在上面那块里，不然标记走到那儿会停一下。
  const spans = [
    { top: 20, height: 84 },
    { top: 120, height: 200 },
    { top: 336, height: 64 },
  ];

  it('来回一样', () => {
    for (const x of [0, 0.5, 1, 1.25, 2, 2.9]) {
      expect(indexAtContentY(spans, contentYAtIndex(spans, x))).toBeCloseTo(x, 6);
    }
  });

  it('两头夹住，空项目不出错', () => {
    expect(indexAtContentY(spans, -50)).toBe(0);
    expect(indexAtContentY(spans, 9999)).toBe(3);
    expect(indexAtContentY([], 100)).toBe(0);
    expect(contentYAtIndex([], 3)).toBe(0);
  });
});

describe('刻度', () => {
  it('从上到下不乱序，也不出界', () => {
    const lay = railLayout(200, 700, 120);
    const ys = Array.from({ length: 200 }, (_, i) => lay.y(i + 0.5));
    expect(ys.every((y, i) => i === 0 || y > ys[i - 1]!)).toBe(true);
    expect(ys[0]).toBeGreaterThanOrEqual(0);
    expect(ys[199]).toBeLessThanOrEqual(700);
  });

  it('指到哪块就是哪块', () => {
    for (const i of [0.5, 60.5, 199.5]) {
      expect(Math.abs(railIndexAt(railLayout(200, 700, i).y(i), 200, 700) - i)).toBeLessThan(0.05);
    }
  });
});

describe('点中一块之后', () => {
  it('装得下就放正中', () => expect(landingTop({ top: 1000, height: 200 }, 800)).toBe(700));

  it('装不下就从头读，上面留 24', () => expect(landingTop({ top: 1000, height: 1200 }, 800)).toBe(976));
});
