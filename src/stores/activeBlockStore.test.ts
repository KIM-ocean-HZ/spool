import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useActiveBlockStore } from './activeBlockStore';

// P32 任务 3：滑槽上点中的那一块一直亮着，直到滚轮、点按或键盘动了。别处点亮的照旧 3 秒后自己暗下去。
const s = () => useActiveBlockStore.getState();

describe('activeBlockStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useActiveBlockStore.setState({ activeBlockId: null, heldBlockId: null });
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('平常点亮的，3 秒后自己暗下去', () => {
    s().setActive('a');
    expect(s().activeBlockId).toBe('a');
    vi.advanceTimersByTime(3000);
    expect(s().activeBlockId).toBeNull();
  });

  it('按住的一直亮着，松开才暗', () => {
    s().hold('a');
    vi.advanceTimersByTime(60_000);
    expect(s().activeBlockId).toBe('a');
    s().release();
    expect(s().activeBlockId).toBeNull();
    expect(s().heldBlockId).toBeNull();
  });

  it('先平常点亮、再按住：前一次的 3 秒到了也不许把它关掉', () => {
    s().setActive('a');
    vi.advanceTimersByTime(2000);
    s().hold('a');
    vi.advanceTimersByTime(5000);
    expect(s().activeBlockId).toBe('a');
  });

  it('按住的那一块被别处又点亮一次（查找跳过来），不给它上表', () => {
    s().hold('a');
    s().setActive('a');
    vi.advanceTimersByTime(5000);
    expect(s().activeBlockId).toBe('a');
  });

  it('点亮别的块：换过去，那一块照旧 3 秒', () => {
    s().hold('a');
    s().setActive('b');
    expect([s().activeBlockId, s().heldBlockId]).toEqual(['b', null]);
    vi.advanceTimersByTime(3000);
    expect(s().activeBlockId).toBeNull();
  });

  it('没有按住的，松开不碰平常点亮的那一块', () => {
    s().setActive('a');
    s().release();
    expect(s().activeBlockId).toBe('a');
  });
});
