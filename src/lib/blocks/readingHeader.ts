import { indexAtContentY, type Span } from './railGeometry';

// P32 任务 4：一块很长，读着读着它的编号和批注滚上去了，时间线顶上替它留一行（ReadingHeader.tsx）。
// 这里只管一件事：现在该不该留，留的是哪一块。

/** 块自己的编号到这儿为止（上边距 12 px 加那一行，三位数的圆圈量出来是 31.5）。它还看得见就不留，
 *  不然上下叠着两个一样的编号。 */
const OWN_NUMBER = 32;
/** 没读完的只剩不到这么多：收起来，不挡下一块的头。 */
const WORTH_KEEPING = 160;

/** 顶上那一行该写第几块；不该有那一行就是 null。 */
export const readingHeaderFor = (spans: readonly Span[], scrollTop: number): number | null => {
  const i = Math.floor(indexAtContentY(spans, scrollTop));
  const span = spans[i];
  if (!span) return null;
  const read = scrollTop - span.top;
  return read >= OWN_NUMBER && span.height - read >= WORTH_KEEPING ? i : null;
};
