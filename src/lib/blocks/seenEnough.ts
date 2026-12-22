// P32：左栏的绿灯什么时候灭 —— AI 新写的那一块真的露在屏幕上了才算看见（BlockFeed 里的观察）。

/** 露出一半就算；很高的块露不出一半，露出这么多 px 就算。 */
const ENOUGH_PX = 120;
/** 每多露出这么多 px，再问一次。 */
const STEP_PX = 100;

export const seenEnough = (blockHeight: number, visible: number): boolean =>
  visible >= Math.min(blockHeight / 2, ENOUGH_PX);

/** 观察这一块用的阈值：每多露出 100 px 问一次，正好够数的那一下也问一次。
 *  ⚠️ 按块高算，⛔ 别用固定的几档：原来是 0、¼、½、1，比四屏还高的块露不到 ¼，只在刚冒头那一下问过一次，
 *  灯就一直亮着。 */
export const seenThresholds = (blockHeight: number): number[] => {
  const height = Math.max(blockHeight, 1);
  const stops = [Math.min(height / 2, ENOUGH_PX)];
  for (let px = 0; px <= height; px += STEP_PX) stops.push(px);
  return stops.sort((a, b) => a - b).map((px) => px / height);
};
