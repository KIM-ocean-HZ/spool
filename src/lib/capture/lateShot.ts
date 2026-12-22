// P32 任务 10 (Ocean 2026-12-21) — a screenshot captured before the system has written it.
//
// While the floating thumbnail is up the picture is on no disk at all (measured, P12 第 237 条), so
// the card comes up first and the picture follows: into the card while it is up, onto the block if the
// words were saved before it came, nowhere if the capture was thrown away. One of these per
// screenshot; what each answer means in the library is stores/lateShots.ts.
export type LateShot = { step: 'waiting' } | { step: 'saved'; blockId: string } | { step: 'done' };

export type ShotEvent =
  /** The words were stored as a block of their own, before the picture. */
  | { type: 'save'; blockId: string }
  | { type: 'picture' }
  | { type: 'discard' }
  /** A minute went by, or the picture cannot be read. */
  | { type: 'timeout' };

export const lateShot = (
  s: LateShot,
  e: ShotEvent,
): { next: LateShot; then: 'show-in-card' | 'add-to-block' | 'say-missing' | 'nothing' } => {
  if (s.step === 'done') return { next: s, then: 'nothing' };
  if (e.type === 'save') return { next: { step: 'saved', blockId: e.blockId }, then: 'nothing' };
  const next: LateShot = { step: 'done' };
  if (e.type === 'picture') return { next, then: s.step === 'saved' ? 'add-to-block' : 'show-in-card' };
  return { next, then: e.type === 'timeout' ? 'say-missing' : 'nothing' };
};
