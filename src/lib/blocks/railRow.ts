import type { Block } from '@/lib/db/blocks';
import { dateLocale, t } from '@/lib/i18n';
import { isUserWritten } from './annotationAuthor';
import { plainText } from './contentRuns';
import { IMAGE_LINE_RE } from './imageLines';
import { focusLineAt, indexAtContentY, type Span } from './railGeometry';
import { isMcpSource } from './sourceIcon';

// P32 任务 3：右边滑槽的目录里，一块怎么写成一行；以及「现在算哪一块」。

/** 谁写的。⚠️ 你在别人的内容上写了批注，也算你写的（isUserWritten）。 */
export type WrittenBy = 'mine' | 'capture' | 'ai';

export const writtenBy = (b: Block): WrittenBy =>
  isUserWritten(b) ? 'mine' : isMcpSource(b.source) ? 'ai' : 'capture';

export interface RailRow {
  id: string;
  seq: number | null;
  day: string;
  /** 空的 = 这一块一个字都没有。 */
  title: string;
  by: WrittenBy;
}

/** 只看开头这么多字：一万字的块，标题也只在它的头一行里。 */
const HEAD = 240;
const TITLE_MAX = 80;

const firstLine = (text: string): string => {
  const raw = text.split('\n').find((l) => l.trim()) ?? '';
  // 图片那一行存的是 `![说明](spool-image:编号)`：有说明就用说明，没有就说它是图片，⛔ 不漏编号。
  const picture = IMAGE_LINE_RE.exec(raw);
  if (picture) return picture[1]!.trim() || t('图片');
  const line = plainText(text.trimStart().slice(0, HEAD))
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  if (!line) return '';
  return line.length <= TITLE_MAX ? line : `${line.slice(0, TITLE_MAX - 1)}…`;
};

/** 标题：先看你怎么说（批注），再看它是什么（块简述），最后看正文第一行。 */
export const railRow = (b: Block): RailRow => ({
  id: b.id,
  seq: b.seq,
  day: new Date(b.createdAt).toLocaleDateString(dateLocale(), { month: 'numeric', day: 'numeric' }),
  title: firstLine(b.annotation ?? '') || firstLine(b.gist ?? '') || firstLine(b.content),
  by: writtenBy(b),
});

/** 标记停在哪（块号，带小数）：点中的那块（还没动过）停在它正中，否则就是阅读线。 */
export const readerAt = (
  picked: number | null,
  spans: readonly Span[],
  scrollTop: number,
  viewport: number,
  content: number,
): number =>
  picked === null
    ? indexAtContentY(spans, focusLineAt(scrollTop, viewport, content))
    : picked + 0.5;

/** 现在算哪一块：点中的那块（还没动过）优先，否则是阅读线上的那块。一块都没有是 -1。 */
export const litIndex = (
  picked: number | null,
  spans: readonly Span[],
  scrollTop: number,
  viewport: number,
  content: number,
): number =>
  Math.min(spans.length - 1, Math.floor(readerAt(picked, spans, scrollTop, viewport, content)));
