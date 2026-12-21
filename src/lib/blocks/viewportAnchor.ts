import { landingTop, type Span } from './railGeometry';
import { litIndex } from './railRow';

// Which block is the reader actually looking at?
//
// Three features need this answer and NONE of them had one before (WORKPLAN §2.V1 checked
// the same thing): V2's ↓/↑ need a starting point when the user has not clicked anything
// yet, V2's scale rail needs to light the right tick, and V1 needs an anchor to remember a
// project's reading position by.
// P32 (Ocean 2026-12-21: 「应该以视口中心为准」): the rail and the remembered position answer with
// the block on the reading line (`blockAtReadingLine`); ↓/↑ still start from the topmost one.
//
// ⚠️ `BlockFeed.tsx`'s `selectionAnchor` / `marqueeOriginContent` are NOT this. Those are
// the drag-marquee's anchors — a selection origin in content coordinates. Reaching for one
// of them here would silently tie reading position to whatever the user last shift-clicked.
//
// The answer is read off the DOM rather than tracked in state on purpose: the feed's
// mounted set already IS the source of truth (BlockFeed renders `[data-block-id]` in feed
// order, tail-window included), so nothing can drift out of sync with it. Same technique
// the drag-marquee already uses per frame.
export const topmostVisibleBlockId = (container: HTMLElement | null): string | null => {
  if (!container) return null;
  const fold = container.getBoundingClientRect().top;
  for (const el of container.querySelectorAll<HTMLElement>('[data-block-id]')) {
    // DOM order is feed order, so the first block whose bottom has not yet passed above
    // the fold is the topmost one still on screen — no need to compare the rest.
    if (el.getBoundingClientRect().bottom > fold) return el.dataset.blockId ?? null;
  }
  return null;
};

// Every block currently mounted, in feed order. It deliberately describes the MOUNTED set
// rather than the thread's full history, because that set is exactly what the container can
// scroll to (past BlockFeed's 200-block tail window, older blocks are one 「查看更早的」click
// away and genuinely are not scrollable yet).
export const mountedBlockIds = (container: HTMLElement | null): string[] => {
  if (!container) return [];
  return [...container.querySelectorAll<HTMLElement>('[data-block-id]')]
    .map((el) => el.dataset.blockId)
    .filter((id): id is string => Boolean(id));
};

/** The same blocks with where each one sits in the scroll container's content — the numbers do
 *  not change as the feed scrolls. The scale rail draws from this. One layout read for all of
 *  them: call it when the layout changes, never per scroll frame. */
export const measureBlocks = (
  container: HTMLElement | null,
): { ids: string[]; spans: Span[] } => {
  const ids: string[] = [];
  const spans: Span[] = [];
  if (!container) return { ids, spans };
  const origin = container.getBoundingClientRect().top - container.scrollTop;
  for (const el of container.querySelectorAll<HTMLElement>('[data-block-id]')) {
    const id = el.dataset.blockId;
    if (!id) continue;
    const rect = el.getBoundingClientRect();
    ids.push(id);
    spans.push({ top: rect.top - origin, height: rect.height });
  }
  return { ids, spans };
};

/** The block on the reading line (the middle of the viewport, sliding to the edges at both ends) —
 *  what 「回到上次看到的地方」 remembers, and the same block the rail's marker is on. */
export const blockAtReadingLine = (container: HTMLElement | null): string | null => {
  if (!container) return null;
  const { ids, spans } = measureBlocks(container);
  const at = litIndex(
    null,
    spans,
    container.scrollTop,
    container.clientHeight,
    container.scrollHeight,
  );
  return ids[at] ?? null;
};

/** Bring a block to where it should be read (`landingTop`): in the middle when all of it fits,
 *  from its first line when it does not. */
export const landOnBlock = (
  container: HTMLElement | null,
  blockId: string,
  behavior: ScrollBehavior = 'smooth',
): void => {
  if (!container) return;
  const { ids, spans } = measureBlocks(container);
  const span = spans[ids.indexOf(blockId)];
  if (span) container.scrollTo({ top: landingTop(span, container.clientHeight), behavior });
};

// Scroll a block to the top of the feed, the way arriving at a block should look: it lands
// where reading starts, not wherever `scrollIntoView` decides is nearest.
export const scrollBlockIntoView = (
  container: HTMLElement | null,
  blockId: string,
  behavior: ScrollBehavior = 'smooth',
): void => {
  if (!container) return;
  const el = container.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
  if (!el) return;
  const delta = el.getBoundingClientRect().top - container.getBoundingClientRect().top;
  // A small breathing margin so the landed block does not sit flush against the top edge.
  container.scrollTo({ top: container.scrollTop + delta - 8, behavior });
};

// The two pure decisions the DOM shells above feed into, kept out here because they are the
// parts that can be wrong in a way nobody sees: everything else in this file is a rect read.
// (This project runs vitest with no DOM environment on purpose — see MarkdownContent.test.tsx
// — so a decision that stays inside an event handler is a decision that never gets tested.)

/** Where ↓ / ↑ land. `from` is the current cursor, or null when the user has not picked
 *  anything yet — in which case the caller passes the topmost visible block instead.
 *  ⚠️ Clamped at both ends, never wrapped: pressing ↓ on the newest block stays there.
 *  Wrapping around to the top of a long project is a jump the reader did not ask for and
 *  cannot undo by eye. */
export const stepBlockIndex = (
  ids: readonly string[],
  from: string | null,
  step: 1 | -1,
): string | null => {
  if (ids.length === 0) return null;
  const at = from === null ? -1 : ids.indexOf(from);
  // An unknown or absent cursor means "start at the near end and take one step in".
  if (at === -1) return (step === 1 ? ids[0] : ids[ids.length - 1]) ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, at + step))] ?? null;
};
