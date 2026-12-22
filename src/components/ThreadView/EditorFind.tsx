import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { EditorPlace } from '@/lib/search/findKey';
import { buildHitOffsets } from '@/lib/search/query';
import { useSearchStore } from '@/stores/searchStore';

// P32 任务 7：编辑一块的时候按 ⌘F，查的是编辑面板里现在的字。这里是面板那一头：把每个输入框的字报给
// searchStore（`editor`），再把对上的地方画在字底下。
//
// ⚠️ 为什么要自己画：输入框里放不了 <mark>，它自己的选区又只有光标在它里面时才看得见（WebKit 和
//    Chromium 都是），而按 Enter 找下一处的时候，光标在查找条里。
// ⛔ 别改成把光标移进输入框：那样第二下 Enter 会把刚选中的词换成一个换行。

/** 放在编辑面板里、所有输入框前面：查找条开着的时候报上面板里现在的字，面板关了也说一声。 */
export function EditorTexts({ blockId, texts }: { blockId: string; texts: string[] }) {
  const finding = useSearchStore((s) => s.findThreadId !== null);
  // 两块都有上次没点「完成」的字，就有两张面板叠着：上面那张关了，下面那张接着报。
  const vacant = useSearchStore((s) => s.editor === null);
  const all = texts.join('\u0000');
  useLayoutEffect(() => {
    if (finding) useSearchStore.getState().setEditor(blockId, all.split('\u0000'));
  }, [finding, vacant, blockId, all]);
  useLayoutEffect(() => () => useSearchStore.getState().leaveEditor(blockId), [finding, blockId]);
  return null;
}

type Field = HTMLTextAreaElement | HTMLInputElement;

const select = (field: Field, at: EditorPlace): void => {
  field.focus({ preventScroll: true });
  field.setSelectionRange(at.start, at.end);
};

/** 紧挨着放在一个输入框前面，两个一起装在一个 `relative isolate` 的盒子里；输入框自己的底色要透明。
 *  `box` = 它是面板里从上往下第几个输入框，和 `EditorTexts` 的 `texts` 对得上。 */
export function FindMarks({ box, text }: { box: number; text: string }) {
  const finding = useSearchStore((s) => s.findThreadId !== null);
  return finding ? <Marks box={box} text={text} /> : null;
}

/** 照着输入框抄的几样：都一样，两边的字才会在同一个地方换行。行高另算（见 `fit`）。 */
const SAME = [
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'letterSpacing',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const;

function Marks({ box, text }: { box: number; text: string }) {
  const query = useSearchStore((s) => s.activeQuery);
  const at = useSearchStore((s) => (s.editor?.at?.box === box ? s.editor.at : null));
  const hits = useMemo(() => buildHitOffsets(text, null, query), [text, query]);
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(at);
  last.current = at;

  useLayoutEffect(() => {
    const layer = ref.current!;
    const field = layer.nextElementSibling as Field;
    layer.style.whiteSpace = field.tagName === 'INPUT' ? 'pre' : 'pre-wrap';

    const follow = (): void => {
      layer.scrollTop = field.scrollTop;
      layer.scrollLeft = field.scrollLeft;
    };
    // `contentRect` is the room its text really has, to the fraction, scroll bar taken off.
    const fit = (room: { width: number; height: number }): void => {
      const same = getComputedStyle(field);
      for (const p of SAME) layer.style[p] = same[p];
      // ⚠️ 行高抄倍数，不抄像素：输入框写的是倍数，两种写法取整不一样，每行差 1/64 px，一千行就错开半行。
      const times = parseFloat(same.lineHeight) / parseFloat(same.fontSize);
      layer.style.lineHeight = Number.isNaN(times) ? 'normal' : times.toFixed(4);
      // ⛔ 不用 clientLeft：Chromium 里单行输入框的那个数把内边距也算进去了。
      layer.style.left = same.borderLeftWidth;
      layer.style.top = same.borderTopWidth;
      layer.style.width = `${room.width}px`;
      layer.style.height = `${room.height}px`;
      follow();
    };
    const pad = getComputedStyle(field);
    fit({
      width: field.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight),
      height: field.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom),
    });
    const resized = new ResizeObserver(([entry]) => entry && fit(entry.contentRect));
    resized.observe(field);
    field.addEventListener('scroll', follow);

    // 光标在这一格里：下一处从它这儿往下找。
    const caret = (): void => {
      if (document.activeElement !== field) return;
      const { selectionStart, selectionEnd } = field;
      useSearchStore.getState().moveCaret({ box, start: selectionStart ?? 0, end: selectionEnd ?? 0 });
    };
    caret();
    document.addEventListener('selectionchange', caret);

    return () => {
      resized.disconnect();
      field.removeEventListener('scroll', follow);
      document.removeEventListener('selectionchange', caret);
      // 查找条关了、面板还在：光标回到字里，停着的那一处就是选中的。
      if (useSearchStore.getState().findThreadId === null && last.current) select(field, last.current);
    };
  }, [box]);

  // 走到了这一格里的一处：滚到看得见。光标本来就在面板里（在字里按 ⌘G），就直接选中它；在查找条里就
  // 不动它。
  useLayoutEffect(() => {
    if (!at?.found) return;
    const layer = ref.current!;
    const field = layer.nextElementSibling as Field;
    if (layer.closest('[data-block-editor-panel]')?.contains(document.activeElement)) select(field, at);
    layer.querySelector('mark[data-here]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    field.scrollTop = layer.scrollTop;
    field.scrollLeft = layer.scrollLeft;
  }, [at]);

  const parts: ReactNode[] = [];
  let from = 0;
  for (const h of hits) {
    const here = at?.start === h.start && at.end === h.end;
    parts.push(
      text.slice(from, h.start),
      <mark
        key={h.start}
        data-here={here || undefined}
        className={`scroll-mx-2 scroll-my-12 rounded-sm text-transparent ${
          here
            ? 'bg-[var(--highlight)] shadow-[inset_0_0_0_1px_var(--accent-2)]'
            : 'bg-[var(--selection)]'
        }`}
      >
        {text.slice(h.start, h.end)}
      </mark>,
    );
    from = h.end;
  }
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute -z-10 box-content select-none overflow-hidden break-words text-transparent"
    >
      {parts}
      {text.slice(from)}
      {/* 末尾是空行的时候，输入框里那一行也占地方。 */}
      {'\u200b'}
    </div>
  );
}
