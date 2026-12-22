import { describe, expect, it } from 'vitest';
import { arrowStart, stepBlockIndex } from './viewportAnchor';

// V2 ② (WORKPLAN §2.V2). The DOM halves of viewportAnchor.ts are rect reads with no
// decisions in them; this one carries the decision.
const ids = ['a', 'b', 'c'];

describe('stepBlockIndex', () => {
  it('walks one block at a time in both directions', () => {
    expect(stepBlockIndex(ids, 'a', 1)).toBe('b');
    expect(stepBlockIndex(ids, 'b', 1)).toBe('c');
    expect(stepBlockIndex(ids, 'c', -1)).toBe('b');
  });

  it('clamps at both ends instead of wrapping', () => {
    // ⚠️ The point of the whole helper: ↓ on the newest block must STAY on the newest block.
    // Wrapping here would silently throw the reader back to the top of the project.
    expect(stepBlockIndex(ids, 'c', 1)).toBe('c');
    expect(stepBlockIndex(ids, 'a', -1)).toBe('a');
  });

  it('starts from the near end when there is no cursor yet', () => {
    expect(stepBlockIndex(ids, null, 1)).toBe('a');
    expect(stepBlockIndex(ids, null, -1)).toBe('c');
  });

  it('treats a cursor that is no longer in the feed as no cursor', () => {
    // Happens for real: the cursor block gets deleted, or scrolls out of the tail window.
    expect(stepBlockIndex(ids, 'gone', 1)).toBe('a');
  });

  it('has nothing to say about an empty feed', () => {
    expect(stepBlockIndex([], null, 1)).toBeNull();
    expect(stepBlockIndex([], 'a', -1)).toBeNull();
  });
});

// P32 (Ocean 2026-12-22, 第 416 条): the last block lit, as long as the reader has not left it; once they
// have, the one the rail's marker is on. 「在不在屏幕上」 alone cannot tell the two apart — holding ↓, the
// lit block runs ahead of the scroll and is off screen most of the time.
describe('arrowStart', () => {
  const at = { cursor: 'b7', onScreen: true, movedByHand: false, middle: 'b86' };

  it('goes on from the last block lit while any of it shows', () => {
    expect(arrowStart(at)).toBe('b7');
    expect(arrowStart({ ...at, movedByHand: true })).toBe('b7'); // 滚了一点，还看得见
  });

  it('starts from the middle once the reader has scrolled away from it', () => {
    expect(arrowStart({ ...at, onScreen: false, movedByHand: true })).toBe('b86');
  });

  it('is not pulled back while the scroll is still catching up', () => {
    expect(arrowStart({ ...at, onScreen: false })).toBe('b7'); // 还在滚过去的路上
  });

  it('starts from the middle when nothing has been lit yet', () => {
    expect(arrowStart({ ...at, cursor: null, onScreen: false })).toBe('b86');
    expect(arrowStart({ cursor: null, onScreen: false, movedByHand: false, middle: null })).toBeNull();
  });
});
