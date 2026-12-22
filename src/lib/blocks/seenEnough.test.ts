import { describe, expect, it } from 'vitest';
import { seenEnough, seenThresholds } from './seenEnough';

// P32-13: the green dot goes out when a block an AI wrote has really been on screen.
describe('seenEnough', () => {
  it('half of a block, or 120 px of one too tall to show half', () => {
    expect(seenEnough(100, 50)).toBe(true); // 露出一半
    expect(seenEnough(100, 49)).toBe(false);
    expect(seenEnough(5000, 120)).toBe(true); // 很高的块，露出 120 px 就算
    expect(seenEnough(5000, 80)).toBe(false);
  });
});

describe('seenThresholds', () => {
  const inPx = (height: number) => seenThresholds(height).map((r) => Math.round(r * height));

  it('asks again every 100 px, and at the very point where it counts', () => {
    // 5000 px in an 800 px window is never more than 16% on screen: with 0, ¼, ½, 1 the question was
    // asked once, at its first pixel, and never again.
    expect(inPx(5000).slice(0, 5)).toEqual([0, 100, 120, 200, 300]);
    expect(inPx(5000)).toHaveLength(52);
    expect(inPx(80)).toEqual([0, 40]);
    expect(inPx(150)).toEqual([0, 75, 100]);
  });

  it('only fractions an observer accepts, whatever the height', () => {
    for (const h of [0, 0.5, 33.33, 100, 240, 4999.7, 60_000]) {
      const all = seenThresholds(h);
      expect(all.every((r) => r >= 0 && r <= 1), `${h}`).toBe(true);
      expect([...all].sort((a, b) => a - b)).toEqual(all);
    }
  });
});
