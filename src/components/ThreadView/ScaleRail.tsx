import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  contentYAtIndex,
  landingTop,
  lensLength,
  railIndexAt,
  railLayout,
  scrollTopForFocus,
  type Span,
} from '@/lib/blocks/railGeometry';
import { railRow, readerAt, writtenBy, type WrittenBy } from '@/lib/blocks/railRow';
import { measureBlocks } from '@/lib/blocks/viewportAnchor';
import { useT } from '@/lib/i18n';
import { hitLead, hitsInBlocks, type BlockHit } from '@/lib/search/query';
import { useActiveBlockStore } from '@/stores/activeBlockStore';
import { useBlocksStore } from '@/stores/blocksStore';
import { namesOf, useSearchStore } from '@/stores/searchStore';
import SeqBadge from './SeqBadge';

// 时间线右边那条滑槽：一块一根刻度，标记跟着读的位置连续走，停上去左边出一份目录，点和拖都能走。
//
// ⭐⭐ P32（Ocean 2026-12-21）整个换过。他原来的两句话：「现在是一格一格跳动，中间的过渡很卡很难受」
// 和「应该以视口中心为准，不是以最上面那一块为准」。三处根本的不同：
//   · 位置带小数 —— 标记停在「第几块读到几成」，不是「第几块」（railGeometry.ts）；
//   · 以屏幕正中那条阅读线为准，到头尾滑向边上；
//   · 刻度画在一张 canvas 上，一帧画一次。⛔ 滚动时不许 `setState`：以前每换一格，两百根刻度
//     连同整条时间线一起重画（200 块实测，拖动时每帧 36 ms）。
//
// ⚠️⚠️ 它必须挂在滚动容器**旁边**，不能挂在里面（LogView 就是这么放的）。滚动容器里的绝对定位
// 是对着滚动的**内容**算的，挂进去就跟着时间线一起滚走了 —— 第一版就是这样，Ocean 的原话是
// 「根本调不出来,只有划到最顶部才能看到」。
//
// ⚠️ 只画**挂载着的**块（`data-block-id`）：更早的块要先点「显示更早的」才滚得到，给一根跳不过去的
// 刻度是骗人。
//
// ⭐ 查找开着的时候这一列同时是命中图（Ocean 2026-08-27）：对上的块，刻度是强调色、有最短长度；
// 目录里那一行写的是对上的那句话；点下去走查找自己的跳转。

// ⚠️ 16 px，一个像素也不多。更宽的热区会盖在时间线上，把右边那一条的划词、悬停、框选全吃掉。
const RAIL_W = 16;
/** 刻度的右端。 */
const TICK_END = RAIL_W - 3;

/** 谁写的，看长短和深浅就分得出来：你写的最长最深，捕捉的次之，AI 写的最短最浅。 */
const TICK: Record<WrittenBy, { len: number; alpha: number }> = {
  mine: { len: 7, alpha: 0.42 },
  capture: { len: 5, alpha: 0.26 },
  ai: { len: 3, alpha: 0.16 },
};
/** 放大镜底下最多再长这么多。 */
const LENS_LEN = 5;
/** 指针在滑槽上：整条一起深一档。 */
const NEAR_ALPHA = 0.22;
/** 查找命中。⚠️ 长度有下限：命中常常在远处，按 AI 那 3 px 画出来就淹在一列灰线里了。 */
const HIT_LEN = 9;
const HIT_ALPHA = 0.6;
/** 标记：你读到这儿。 */
const MARKER_LEN = 12;
/** 放大镜每一帧走完剩下那段路的几成。 */
const GLIDE = 0.35;

/** 目录：指着的那块前后各 5 行。 */
const HALF = 5;
const ROWS = HALF * 2 + 1;
const ROW_H = 28;
/** 目录里第一行上面有多高（边框 1 + 内边距 6）。 */
const LIST_PAD = 7;
/** 目录离滑槽上下两头至少这么远。 */
const LIST_EDGE = 8;
/** 指针停这么久才出目录。⚠️ 滑槽夹在时间线和右边栏中间，鼠标从左到右只是路过也会碰到它；
 *  没有这一下，每路过一次目录就闪一次。 */
const REST_MS = 80;
/** 按下去之后移过这么多才算拖，手抖一下还是点。 */
const DRAG_PX = 3;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 点中这一块之后真的会停在哪：`landingTop` 按这条时间线的头尾夹过。 */
const landing = (c: HTMLElement, span: Span): number =>
  clamp(landingTop(span, c.clientHeight), 0, Math.max(0, c.scrollHeight - c.clientHeight));

interface Props {
  scrollRef: RefObject<HTMLDivElement | null>;
  /** 块数。变了就重新量、重新盯。 */
  revision: number;
  threadId: string;
}

/** 目录开着：从第几块画起、指着的是第几行、放在多高。 */
interface Directory {
  first: number;
  here: number;
  top: number;
}

export default function ScaleRail({ scrollRef, revision, threadId }: Props) {
  const t = useT();
  const blocks = useBlocksStore((s) => s.byThread[threadId]);
  const byId = useMemo(() => new Map((blocks ?? []).map((b) => [b.id, b] as const)), [blocks]);

  // 查找开在这个项目里的时候，对上的块。⚠️ 和查找条**同一份**：同一个 `hitsInBlocks`、同一句
  // `activeQuery` —— 查找条上按回车走过的，正是这里亮着的那几根。
  const finding = useSearchStore((s) => s.findThreadId === threadId);
  const query = useSearchStore((s) => s.activeQuery);
  const hits = useMemo(() => {
    const map = new Map<string, BlockHit>();
    if (!finding) return map;
    for (const hit of hitsInBlocks(blocks ?? [], query, namesOf(threadId))) map.set(hit.blockId, hit);
    return map;
  }, [finding, query, blocks, threadId]);

  /** 只有一块的项目不画：一根刻度说不出任何看不见的事。 */
  const [ready, setReady] = useState(false);
  const [list, setList] = useState<Directory | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // 下面这些全是 ref：滚动和拖动每一帧都在改它们，画的时候直接读，不经过 React。
  const ids = useRef<string[]>([]);
  const spans = useRef<Span[]>([]);
  const railH = useRef(0);
  /** 三个位置都是块号，带小数：标记在哪、放大镜在哪、指针指着哪（没指着就是 null）。 */
  const reader = useRef(0);
  const lens = useRef(0);
  const pointer = useRef<number | null>(null);
  /** 点中的那一块。时间线从那以后没动过的话，标记停在它上面，不管阅读线在哪 —— 头尾和一屏
   *  装得下的项目里，点中的块到不了屏幕正中，标记不能点了又自己跳走。 */
  const picked = useRef<string | null>(null);
  /** 点中的那一块要滚到哪。它还亮着的时候布局变了，就照它再对准一次。null = 不归这里对准
   *  （没有点中的，或者是查找在带路）。 */
  const aim = useRef<number | null>(null);
  /** 动过没有（滚轮、点按、键盘，或者指过滑槽）。没动过就是刚打开：放大镜直接停在落点上，
   *  不从头扫过来。 */
  const touched = useRef(false);
  const dragging = useRef(false);
  const frame = useRef(0);
  const colours = useRef({ ink: '', accent: '' });
  const shown = useRef({ byId, hits });
  shown.current = { byId, hits };

  const draw = useCallback((): void => {
    frame.current = 0;
    const cv = canvas.current;
    const g = cv?.getContext('2d');
    const height = railH.current;
    const n = ids.current.length;
    if (!cv || !g || height <= 0) return;

    // ⚠️ 取整：缩放是 1.25 / 1.5 的屏幕上乘出来是小数，和取过整的 `cv.width` 永远对不上，
    //    就会每一帧重建一次画布。
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(RAIL_W * dpr);
    const h = Math.round(height * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, RAIL_W, height);
    if (n < 2) return;

    const target = pointer.current ?? reader.current;
    const left = target - lens.current;
    lens.current = !touched.current || Math.abs(left) < 0.02 ? target : lens.current + left * GLIDE;

    const lay = railLayout(n, height, lens.current);
    const { ink, accent } = colours.current;
    const near = pointer.current !== null ? NEAR_ALPHA : 0;
    for (let i = 0; i < n; i++) {
      const id = ids.current[i]!;
      const block = shown.current.byId.get(id);
      const tick = TICK[block ? writtenBy(block) : 'ai'];
      const hit = shown.current.hits.has(id);
      const grown = tick.len + LENS_LEN * lensLength(i + 0.5 - lens.current);
      const len = hit ? Math.max(HIT_LEN, grown) : grown;
      g.fillStyle = hit
        ? `rgb(${accent} / ${HIT_ALPHA + near})`
        : `rgb(${ink} / ${tick.alpha + near})`;
      // 对齐到整数个设备像素，不然 1 px 的线在普通屏上会糊成两行。
      g.fillRect(TICK_END - len, Math.round((lay.y(i + 0.5) - 0.5) * dpr) / dpr, len, 1);
    }
    // 标记不对齐：它要跟着阅读线连续走，对齐了就又是一格一格的。
    g.fillStyle = `rgb(${accent})`;
    g.fillRect(TICK_END - MARKER_LEN, lay.y(reader.current) - 1, MARKER_LEN, 2);

    if (lens.current !== target) frame.current = requestAnimationFrame(draw);
  }, []);

  const redraw = useCallback((): void => {
    if (!frame.current) frame.current = requestAnimationFrame(draw);
  }, [draw]);

  const read = useCallback((): void => {
    const c = scrollRef.current;
    if (!c) return;
    const at = picked.current === null ? -1 : ids.current.indexOf(picked.current);
    reader.current = readerAt(
      at < 0 ? null : at,
      spans.current,
      c.scrollTop,
      c.clientHeight,
      c.scrollHeight,
    );
    redraw();
  }, [scrollRef, redraw]);

  // 布局变了才量一次，滚动时一次都不量：每一帧量两百块，就是两百次强制布局。
  const measure = useCallback((): void => {
    const c = scrollRef.current;
    if (!c) return;
    const found = measureBlocks(c);
    ids.current = found.ids;
    spans.current = found.spans;
    railH.current = c.clientHeight;
    setReady(found.ids.length >= 2);
    // 跳过去的路上有图片撑开了高度：那一块还亮着，就再对准一次。
    const span = aim.current === null ? undefined : found.spans[found.ids.indexOf(picked.current!)];
    if (aim.current !== null && span) {
      const top = landing(c, span);
      if (Math.abs(top - aim.current) > 1) {
        // 还在路上就接着滑过去；已经到了就当场对准 —— 撑开的是别处，眼前这一块不该动。
        const arrived = Math.abs(c.scrollTop - aim.current) <= 2;
        aim.current = top;
        c.scrollTo({ top, behavior: arrived ? 'auto' : 'smooth' });
      }
    }
    read();
  }, [scrollRef, read]);

  // 块多了少了、展开收起、图片撑开、窗口改大小，都会惊动它。盯两样就够：容器和它里面的内容，
  // ⛔ 不是一块盯一个。
  useEffect(() => {
    const c = scrollRef.current;
    if (!c) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    for (const child of c.children) ro.observe(child);
    return () => ro.disconnect();
  }, [scrollRef, measure, revision]);

  // canvas 不吃 CSS 变量，外观一换（经典 / 情人节、浅 / 深都是 <html> 上的属性）就重读一次。
  useLayoutEffect(() => {
    const root = document.documentElement;
    const load = (): void => {
      const css = getComputedStyle(root);
      colours.current = {
        ink: css.getPropertyValue('--ink-rgb').trim(),
        accent: css.getPropertyValue('--accent-rgb').trim(),
      };
      redraw();
    };
    load();
    const mo = new MutationObserver(load);
    mo.observe(root, { attributes: true });
    return () => mo.disconnect();
  }, [redraw]);

  // 谁写的、对上了哪几块变了，或者画布刚出来：重画。
  useEffect(redraw, [redraw, ready, byId, hits]);

  /** 滚轮、点按或键盘动了：点中的那一块不再一直亮着，也不再替它对准。
   *  ⚠️ 标记不在这里走，要等时间线真的动了（onScroll）。一屏装得下的项目永远滚不动，松开就走的
   *  话，点完再点别处，标记会自己跳到正中间去。 */
  const release = useCallback((): void => {
    touched.current = true;
    aim.current = null;
    useActiveBlockStore.getState().release();
  }, []);

  useEffect(() => {
    const c = scrollRef.current;
    if (!c) return;
    const onScroll = (): void => {
      if (useActiveBlockStore.getState().heldBlockId === null) picked.current = null;
      read();
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) release();
    };
    c.addEventListener('scroll', onScroll, { passive: true });
    c.addEventListener('wheel', release, { passive: true });
    // 捕获阶段：先松开，再轮到被点的那一块、被按的 ↑ / ↓ 去点亮自己。
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', release, true);
    return () => {
      c.removeEventListener('scroll', onScroll);
      c.removeEventListener('wheel', release);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', release, true);
      release();
    };
  }, [scrollRef, read, release]);

  /** 目录该放在哪；还没出来的时候也一直更新，出来那一刻就在指针现在指着的地方。 */
  const place = useRef<Directory | null>(null);
  const resting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopResting = (): void => {
    if (resting.current !== null) clearTimeout(resting.current);
    resting.current = null;
  };
  useEffect(
    () => () => {
      stopResting();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  const indexOf = (x: number): number => clamp(Math.floor(x), 0, ids.current.length - 1);

  /** 指针到了滑槽上这个高度：放大镜跟过去，目录也跟过去。返回指着哪儿。 */
  const pointAt = (clientY: number, atOnce: boolean): number => {
    const y = clientY - (box.current?.getBoundingClientRect().top ?? 0);
    const x = railIndexAt(y, ids.current.length, railH.current);
    touched.current = true;
    pointer.current = x;
    redraw();

    // 指着的那一行和指针一样高；到了头尾，整份目录停住，换成那一行往边上走 —— 不留空行。
    const n = ids.current.length;
    const at = indexOf(x);
    const first = clamp(at - HALF, 0, Math.max(0, n - ROWS));
    const here = at - first;
    const listH = Math.min(n, ROWS) * ROW_H + LIST_PAD * 2;
    const top = Math.max(
      LIST_EDGE,
      Math.min(y - LIST_PAD - (here + 0.5) * ROW_H, railH.current - listH - LIST_EDGE),
    );
    place.current = { first, here, top };
    if (atOnce || list) {
      stopResting();
      setList(place.current);
    } else {
      // 从碰到滑槽那一刻算起，不是从最后一次移动 —— 不然沿着它一直滑，目录永远出不来。
      resting.current ??= setTimeout(() => {
        resting.current = null;
        setList(place.current);
      }, REST_MS);
    }
    return x;
  };

  const leave = (): void => {
    if (dragging.current) return;
    stopResting();
    pointer.current = null;
    setList(null);
    redraw();
  };

  /** 点刻度，或者点目录里的一行。 */
  const goTo = (i: number): void => {
    const c = scrollRef.current;
    const id = ids.current[i];
    const span = spans.current[i];
    if (!c || !id || !span) return;
    picked.current = id;
    reader.current = i + 0.5;
    redraw();
    useActiveBlockStore.getState().hold(id);
    if (hits.has(id)) {
      // ⚠️ 命中的那一块**不**在这里滚：`jumpToResult` 把它设成查找目标，时间线和块自己会滚到对上的
      // 那个词。两边都滚的话，会先到一处再弹到另一处。
      aim.current = null;
      useSearchStore.getState().jumpToResult(id);
      return;
    }
    aim.current = landing(c, span);
    c.scrollTo({ top: aim.current, behavior: 'smooth' });
  };

  const inList = (e: ReactMouseEvent): boolean =>
    e.target instanceof Element && e.target.closest('[data-rail-list]') !== null;

  const onMouseDown = (e: ReactMouseEvent): void => {
    if (e.button !== 0) return;
    // 不抢焦点：正在打字的框还在打字。目录里也一样，点一行走的是它自己的 onClick。
    e.preventDefault();
    if (inList(e)) return;
    goTo(indexOf(pointAt(e.clientY, true)));

    const from = e.clientY;
    const move = (ev: MouseEvent): void => {
      const c = scrollRef.current;
      if (!c) return;
      const fits = c.scrollHeight <= c.clientHeight;
      if (!dragging.current) {
        if (Math.abs(ev.clientY - from) < DRAG_PX) return;
        dragging.current = true;
        if (!fits) release();
      }
      const x = pointAt(ev.clientY, true);
      reader.current = x;
      if (fits) {
        // 一屏装得下，没有可滚的：拖到哪块，哪块就算点中的那块。
        const id = ids.current[indexOf(x)];
        if (!id || id === picked.current) return;
        picked.current = id;
        useActiveBlockStore.getState().hold(id);
        return;
      }
      c.scrollTop = scrollTopForFocus(
        contentYAtIndex(spans.current, x),
        c.clientHeight,
        c.scrollHeight,
      );
    };
    const up = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      // 松手停在哪块，哪块亮一下：↓ / ↑ 从亮着的那块接着走，不能跳回开始拖的地方。
      const id = ids.current[indexOf(reader.current)];
      if (dragging.current && id) useActiveBlockStore.getState().setActive(id);
      dragging.current = false;
      // 拖着拖着手已经不在滑槽上了：离开的那一下拖的时候没理，这里补上。
      if (!(ev.target instanceof Node && box.current?.contains(ev.target))) leave();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  // 目录上滚轮是翻目录，不是翻时间线。攒够一行的高度才翻一行：触控板一划就是几十个事件，
  // 一个事件翻一行会飞出去。
  const turned = useRef(0);
  const onListWheel = (e: ReactWheelEvent): void => {
    turned.current += e.deltaY;
    const rows = Math.trunc(turned.current / ROW_H);
    if (rows === 0) return;
    turned.current -= rows * ROW_H;
    const last = Math.max(0, ids.current.length - ROWS);
    setList((l) => l && { ...l, first: clamp(l.first + rows, 0, last) });
  };

  if (!ready) return null;

  let day = '';
  return (
    <div
      ref={box}
      data-scale-rail
      onMouseMove={(e) => {
        // 按着键路过（划词、框选、正在拖）不出目录；拖的时候另有人管。
        if (e.buttons === 0 && !inList(e)) pointAt(e.clientY, false);
      }}
      onMouseLeave={leave}
      onMouseDown={onMouseDown}
      onWheel={(e) => {
        // 滑槽在时间线外面，滚轮到不了时间线。点完一根刻度手还停在这儿，接着滚应该照样走。
        if (inList(e)) return;
        release();
        scrollRef.current?.scrollBy({ top: e.deltaY });
      }}
      className={`absolute bottom-0 right-0 top-0 w-4 cursor-pointer ${list ? 'z-20' : 'z-10'}`}
    >
      <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
      {list && (
        // 目录是滑槽的子节点，中间不留缝：从刻度往左挪到目录上，指针一路都在同一棵子树里，
        // 目录不会半路消失。⛔ 里面的鼠标事件别拦（`stopPropagation`）：拖着拖着手偏到目录上，
        // 拖动的监听在 window 上，拦了就断了；别处「点外面就关」的小窗也靠它们。
        <div
          data-rail-list
          onWheel={onListWheel}
          style={{ top: list.top, right: RAIL_W }}
          className="absolute pl-6 pr-1.5"
        >
          <div className="w-[336px] rounded-md border border-line bg-paper py-1.5 shadow-[var(--shadow-toast)]">
            {ids.current.slice(list.first, list.first + ROWS).map((id, k) => {
              const block = byId.get(id);
              if (!block) return null;
              const row = railRow(block);
              const hit = hits.get(id);
              const newDay = row.day !== day;
              day = row.day;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goTo(list.first + k)}
                  style={{ height: ROW_H }}
                  className={`flex w-full items-center gap-2 px-2.5 text-left font-ui text-[12px] leading-[18px] hover:bg-paper-2 ${
                    k === list.here
                      ? 'bg-paper-2 text-ink'
                      : row.by === 'ai'
                        ? 'text-muted'
                        : 'text-ink-2'
                  }`}
                >
                  <span className="w-[34px] flex-none text-right font-mono text-[10px] text-muted">
                    {newDay ? row.day : ''}
                  </span>
                  {row.seq !== null && <SeqBadge seq={row.seq} className="flex-none" />}
                  <span
                    className={`min-w-0 flex-1 truncate ${row.by === 'mine' ? 'font-medium' : ''}`}
                  >
                    {hit ? <HitText hit={hit} /> : row.title || t('（这个块没有文字）')}
                  </span>
                  <span className="flex-none text-[10px] text-muted">
                    {row.by === 'mine' ? t('你') : row.by === 'ai' ? 'AI' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** 一行放得下几个字。⚠️ 从命中的词往前一点开始切（hitLead），不是从行首。 */
const HIT_CHARS = 56;

/** 对上的那一句，词标出来。查找开着的时候人问的是「哪一块里有这个词」，标题答的是另一个问题。 */
function HitText({ hit }: { hit: BlockHit }) {
  const t = useT();
  const { text, match } = hitLead(hit, HIT_CHARS);
  if (!match) return <>{text || t('（这个块没有文字）')}</>;
  return (
    <>
      {text.slice(0, match.start)}
      <mark className="rounded-sm px-0.5 text-ink" style={{ backgroundColor: 'var(--search-hit)' }}>
        {text.slice(match.start, match.end)}
      </mark>
      {text.slice(match.end)}
    </>
  );
}
