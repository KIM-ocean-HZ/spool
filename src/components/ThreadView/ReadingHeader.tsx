import { type RefObject, useEffect, useRef } from 'react';
import type { Span } from '@/lib/blocks/railGeometry';
import { railRow } from '@/lib/blocks/railRow';
import { readingHeaderFor } from '@/lib/blocks/readingHeader';
import { landOnBlock, measureBlocks } from '@/lib/blocks/viewportAnchor';
import { useT } from '@/lib/i18n';
import { useActiveBlockStore } from '@/stores/activeBlockStore';
import { useBlocksStore } from '@/stores/blocksStore';

// P32 任务 4：一块很长，它的编号和批注滚上去了，时间线顶上替它留一行；点一下回到这块的头。
// 只有一个，不是每块一个。
//
// ⚠️⚠️ 它挂在滚动容器**里面**（和滑槽正相反）：鼠标停在它上面滚滚轮，时间线要照样走。挂在外面的话，
// 读着读着手底下冒出一道滚不动的坎。外面那层高度是 0，所以它盖在块上面，不把块往下挤。
//
// ⛔ 滚动时不 `setState`：换到另一块的那一下，直接把字和圆圈写进去。

interface Props {
  scrollRef: RefObject<HTMLDivElement | null>;
  threadId: string;
}

export default function ReadingHeader({ scrollRef, threadId }: Props) {
  const t = useT();
  const blocks = useBlocksStore((s) => s.byThread[threadId]);
  const row = useRef<HTMLButtonElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  /** 现在留的是哪一块；null = 没有那一行，undefined = 还没写过。 */
  const shown = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const c = scrollRef.current;
    if (!c) return;
    let ids: string[] = [];
    let spans: Span[] = [];
    // 批注改了、块删了、换了语言，也走到这里：重写一遍。⛔ 不能写成 null —— 读着的那块被删、顶上
    // 又不该再有那一行的时候，「没有」等于「没变」，它就带着旧字留在那儿了。
    shown.current = undefined;

    const read = (): void => {
      const at = readingHeaderFor(spans, c.scrollTop);
      const id = at === null ? null : ids[at]!;
      if (id === shown.current) return;
      shown.current = id;
      row.current?.toggleAttribute('data-on', id !== null);
      const block = blocks?.find((b) => b.id === id);
      // 收起来的时候字先留着：它是淡出去的，不能先空掉。
      if (!block || !ring.current || !title.current) return;
      // 圆圈照抄这一块自己头上的那个，大小和数字永远一样。
      const own = c.querySelector(
        `[data-block-id="${CSS.escape(block.id)}"] svg[aria-label="#${block.seq}"]`,
      );
      ring.current.replaceChildren(...(own ? [own.cloneNode(true)] : []));
      title.current.textContent = railRow(block).title || t('（这个块没有文字）');
    };
    const measure = (): void => {
      ({ ids, spans } = measureBlocks(c));
      read();
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    for (const child of c.children) ro.observe(child);
    c.addEventListener('scroll', read, { passive: true });
    return () => {
      ro.disconnect();
      c.removeEventListener('scroll', read);
    };
  }, [scrollRef, blocks, t]);

  return (
    // ⚠️ 在时间线上按着鼠标（正在划词）的时候，它不接鼠标。它排在所有块的前面，划词往上拖、拖到它
    // 身上，会一下子从时间线开头全选到这里。
    <div className="sticky top-0 z-10 h-0 has-[+div:active]:pointer-events-none">
      <button
        ref={row}
        type="button"
        data-reading-header
        title={t('回到这一块的开头')}
        onClick={() => {
          const id = shown.current;
          if (!id) return;
          useActiveBlockStore.getState().setActive(id);
          landOnBlock(scrollRef.current, id);
        }}
        // 在同一块里待够 150 ms 才出来（不用停下来，慢慢滚着也算），收起来马上收：一路快滚过去的
        // 长块，不会一块闪一下。
        // 左边 38 px = 时间线的边距加块的边距，圆圈正好和下面那一列圆圈对齐。
        className="invisible absolute inset-x-0 top-0 flex h-7 items-center gap-2 border-b border-line bg-paper px-[38px] text-left font-ui text-[12px] text-ink-2 opacity-0 transition-[opacity,visibility] duration-100 hover:text-accent data-[on]:visible data-[on]:opacity-100 data-[on]:delay-150"
      >
        <span ref={ring} className="flex flex-none text-muted" />
        <span ref={title} className="min-w-0 truncate" />
      </button>
    </div>
  );
}
