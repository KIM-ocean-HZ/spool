// P32 任务 1：右边滑槽的尺子。全是纯函数，一个 DOM 都不碰。
//
// 滑槽上有三把尺子，这里只管它们之间怎么换算：
//   · 内容 y —— 时间线内容里的像素
//   · 块号 x —— 第几块，加上这一块读到几成（0 … n，带小数；第 i 块占 i 到 i + 1）
//   · 滑槽 y —— 滑槽上的像素
//
// ⭐ 块号带小数是这一版的关键。上一版拿的是「最上面露头的那一块」，是个整数 —— 一块读了三屏，
//   标记一动不动，换块时再跳一格（Ocean：「现在是一格一格跳动，中间的过渡很卡很难受」）。

export interface Span {
  top: number;
  height: number;
}

/** 阅读线：读的人现在「在」内容的哪一个 y。平时是屏幕正中；快到头、快到尾的时候滑向边上，
 *  所以第一块和最后一块也够得着（只认正中的话，头尾各有半屏内容永远亮不到）。 */
export const focusLineAt = (scrollTop: number, viewport: number, content: number): number => {
  const max = content - viewport;
  // 一屏装得下：没有可滚的，停在内容正中。
  if (max <= 0) return content / 2;
  const s = Math.min(max, Math.max(0, scrollTop));
  // 只比一屏多一点：头尾两段滑动会叠在一起，改成从头到尾一路匀速。
  if (max < viewport) return s * (1 + viewport / max);
  const half = viewport / 2;
  if (s < half) return 2 * s;
  if (s > max - half) return 2 * s + viewport - max;
  return s + half;
};

/** `focusLineAt` 反过来：要让阅读线落在内容的 `y`，时间线该滚到哪。 */
export const scrollTopForFocus = (y: number, viewport: number, content: number): number => {
  const max = content - viewport;
  if (max <= 0) return 0;
  const clamp = (s: number): number => Math.min(max, Math.max(0, s));
  if (max < viewport) return clamp(y / (1 + viewport / max));
  if (y < viewport) return clamp(y / 2);
  if (y > content - viewport) return clamp((y - viewport + max) / 2);
  return clamp(y - viewport / 2);
};

// 一块的地盘到下一块的头为止，块与块之间那条空也算它的 —— 不然标记走到空里会停一下。
const endOf = (spans: readonly Span[], i: number): number => {
  const next = spans[i + 1];
  if (next) return next.top;
  const last = spans[i]!;
  return last.top + last.height;
};

/** 内容的 `y` 落在第几块、这一块读到几成。 */
export const indexAtContentY = (spans: readonly Span[], y: number): number => {
  if (spans.length === 0) return 0;
  let lo = 0;
  let hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (spans[mid]!.top <= y) lo = mid;
    else hi = mid - 1;
  }
  const { top } = spans[lo]!;
  const end = endOf(spans, lo);
  const read = end > top ? (y - top) / (end - top) : 0;
  return lo + Math.min(1, Math.max(0, read));
};

/** `indexAtContentY` 反过来。 */
export const contentYAtIndex = (spans: readonly Span[], x: number): number => {
  if (spans.length === 0) return 0;
  const i = Math.min(spans.length - 1, Math.max(0, Math.floor(x)));
  const { top } = spans[i]!;
  return top + Math.min(1, Math.max(0, x - i)) * (endOf(spans, i) - top);
};

// 放大镜：一条钟形曲线，镜头底下的刻度摊得开，远处的压得紧。三个数都是试做里看着定下来的 ——
// 镜头宽 3.2 块；最远处的间距是镜头正中的 0.35 / 1.35；间距最大 26 px（块少的项目不铺满整条）。
const SIGMA = 3.2;
const BASE = 0.35;
const MAX_PITCH = 26;
const K = SIGMA * Math.sqrt(Math.PI / 2);

// 误差函数的常用近似（Abramowitz–Stegun 7.1.26，误差不到 1.5e-7）。
const erf = (z: number): number => {
  const t = 1 / (1 + 0.3275911 * Math.abs(z));
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const y = 1 - poly * Math.exp(-z * z);
  return z >= 0 ? y : -y;
};

// 从头到块号 `x` 一共占多少份。是「间距」的积分，所以刻度之间永远是连续的、不会乱序。
const mass = (x: number, focus: number): number =>
  BASE * x + K * (erf((x - focus) / (SIGMA * Math.SQRT2)) + erf(focus / (SIGMA * Math.SQRT2)));

/** 离镜头 `d` 块的刻度伸长几成（0 到 1）。 */
export const lensLength = (d: number): number => Math.exp(-(d * d) / (2 * SIGMA * SIGMA));

/** `n` 块铺在 `height` 高的滑槽上，镜头停在块号 `focus`：块号 → 滑槽 y。 */
export const railLayout = (
  n: number,
  height: number,
  focus: number,
): { y: (x: number) => number } => {
  const total = mass(n, focus);
  const scale = Math.min(height / total, MAX_PITCH / (BASE + 1));
  const pad = (height - total * scale) / 2;
  return { y: (x) => pad + scale * mass(x, focus) };
};

/** 指针在滑槽的 `py` 上，指着哪一块。⚠️ 算的时候镜头就放在答案上 —— 指针底下放大的那一根和
 *  点中的那一块必须是同一个；拿镜头**现在**的位置算，指针一动就会点到隔壁去。 */
export const railIndexAt = (py: number, n: number, height: number): number => {
  let lo = 0;
  let hi = n;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (railLayout(n, height, mid).y(mid) < py) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
};

// 落点上下各留这么多，不贴着边。
const LANDING_MARGIN = 24;

/** 点中一块之后滚到哪：整块装得下就放正中，装不下就从头读。⚠️ 返回的可能小于 0 或超过最大滚动
 *  值，两头由 `scrollTo` 自己夹。 */
export const landingTop = (span: Span, viewport: number): number =>
  span.height <= viewport - 2 * LANDING_MARGIN
    ? span.top + span.height / 2 - viewport / 2
    : span.top - LANDING_MARGIN;
