import { describe, expect, it } from 'vitest';
import { stepBlockIndex } from './viewportAnchor';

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
