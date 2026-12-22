import { describe, expect, it } from 'vitest';
import { lateShot } from './lateShot';

// P32 任务 10 — a screenshot captured before the system has written it: the card is up, the picture follows.
describe('截图后双击，卡片先出来，图后到', () => {
  const waiting = { step: 'waiting' } as const;
  const saved = { step: 'saved', blockId: 'b1' } as const;
  const done = { step: 'done' } as const;

  it('图先到：放进卡片；先按 Enter 存了字：图后补到那一块', () => {
    expect(lateShot(waiting, { type: 'picture' })).toEqual({ next: done, then: 'show-in-card' });
    expect(lateShot(waiting, { type: 'save', blockId: 'b1' })).toEqual({ next: saved, then: 'nothing' });
    expect(lateShot(saved, { type: 'picture' })).toEqual({ next: done, then: 'add-to-block' });
  });

  it('等满一分钟没来：说一声，存没存过字都一样', () => {
    expect(lateShot(saved, { type: 'timeout' })).toEqual({ next: done, then: 'say-missing' });
    expect(lateShot(waiting, { type: 'timeout' })).toEqual({ next: done, then: 'say-missing' });
  });

  it('丢掉之后图才到：不补', () => {
    expect(lateShot(waiting, { type: 'discard' })).toEqual({ next: done, then: 'nothing' });
    expect(lateShot(done, { type: 'picture' })).toEqual({ next: done, then: 'nothing' });
  });
});
