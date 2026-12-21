import { create } from 'zustand';

// v2.9 §9.3 / §19.18: track the most-recently-acted-upon block so it can carry a
// brief background tint while the user works (edit, collapse, annotate). Only ONE
// block is active at a time globally; a new setActive call transfers the highlight
// and resets the fade timer.
//
// The timer reference lives in module scope (not React state) so a BlockItem
// re-render or remount can't drop it on the floor — the fade has to keep running
// even if the block gets unmounted by virtual scrolling.

// Must stay in sync with --block-active-bg-fade-ms in tokens.css: when the class
// is removed the CSS transition handles the visual fade-out over this same window.
const FADE_MS = 3000;

let fadeTimer: ReturnType<typeof setTimeout> | null = null;
const stopFade = (): void => {
  if (fadeTimer !== null) clearTimeout(fadeTimer);
  fadeTimer = null;
};

interface ActiveBlockState {
  activeBlockId: string | null;
  /** P32：在滑槽上点中的那一块。它不走那 3 秒，一直亮到 `release`（滚轮、点按或键盘动了）。 */
  heldBlockId: string | null;
  setActive: (id: string) => void;
  hold: (id: string) => void;
  release: () => void;
}

export const useActiveBlockStore = create<ActiveBlockState>((set, get) => ({
  activeBlockId: null,
  heldBlockId: null,
  setActive: (id) => {
    // Held already: whatever else points at it (a find landing on it) must not start the fade.
    if (get().heldBlockId === id) return;
    stopFade();
    set({ activeBlockId: id, heldBlockId: null });
    fadeTimer = setTimeout(() => {
      fadeTimer = null;
      set({ activeBlockId: null });
    }, FADE_MS);
  },
  hold: (id) => {
    stopFade();
    set({ activeBlockId: id, heldBlockId: id });
  },
  release: () => {
    if (get().heldBlockId !== null) set({ activeBlockId: null, heldBlockId: null });
  },
}));
