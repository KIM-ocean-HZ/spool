import { buildHitOffsets } from './query';

// P32 任务 7：⌘F 先在当前项目里找，再按一次去全库；正在编辑一块时，查的是这一块的字。
// 这里只有判断和数数，界面在 ProjectFindBar / EditorFind，状态在 searchStore。

export type FindKey = 'project' | 'library' | 'none';

/** 按一下 ⌘F 该去哪。`activeId` = 眼前的项目（没有就是 null），`findThreadId` = 查找条已经开在
 *  哪个项目里。'none' = 输入法正在选字，这个键不归我们。 */
export const findKey = (s: {
  activeId: string | null;
  findThreadId: string | null;
  composing: boolean;
}): FindKey => {
  if (s.composing) return 'none';
  return s.activeId !== null && s.activeId !== s.findThreadId ? 'project' : 'library';
};

/** `text` 里从 `from` 往下（1）或往上（-1）的下一处；到头了绕回另一头。一处都没有是 null。
 *  怎么算对上和时间线上同一套（`buildHitOffsets`）。 */
export const nextInText = (
  text: string,
  query: string,
  from: number,
  dir: 1 | -1,
): { start: number; end: number } | null => {
  const hits = buildHitOffsets(text, null, query);
  if (dir < 0) hits.reverse();
  const hit = hits.find((h) => (dir > 0 ? h.start >= from : h.end <= from)) ?? hits[0];
  return hit ? { start: hit.start, end: hit.end } : null;
};

/** 编辑面板里的一个位置：从上往下第几个输入框（正文、图片说明、图片之间的字、批注），第几个字到第几个字。 */
export interface EditorPlace {
  box: number;
  start: number;
  end: number;
}

/** 几个输入框当成一段接一段的字：这一格后面没有了去下一格，最后一格之后回到第一格。
 *  `at` = 从哪儿接着找；null = 从头（往上就是从尾）。 */
export const nextInBoxes = (
  texts: readonly string[],
  query: string,
  at: EditorPlace | null,
  dir: 1 | -1,
): EditorPlace | null => {
  const count = texts.length;
  const edge = dir > 0 ? 0 : Infinity;
  const here = at ?? { box: dir > 0 ? 0 : count - 1, start: edge, end: edge };
  const from = dir > 0 ? here.end : here.start;
  for (let step = 0; step <= count; step++) {
    const box = (here.box + dir * step + 2 * count) % count;
    const hit = nextInText(texts[box] ?? '', query, step === 0 ? from : edge, dir);
    // 第一格里绕了回来 = 这一格后面没有了，先看别的格；转了一圈回到它，才轮到前面那几处。
    const wrapped = hit !== null && step === 0 && (dir > 0 ? hit.start < from : hit.end > from);
    if (hit && !wrapped) return { box, ...hit };
  }
  return null;
};

/** 查找条上那个数：一共几处，光标（或者查找停的地方）走过了几处。 */
export const placeInBoxes = (
  texts: readonly string[],
  query: string,
  at: EditorPlace | null,
): { i: number; n: number } => {
  let i = 0;
  let n = 0;
  texts.forEach((text, box) => {
    const hits = buildHitOffsets(text, null, query);
    n += hits.length;
    if (at && box <= at.box) i += box < at.box ? hits.length : hits.filter((h) => h.start <= at.start).length;
  });
  return { i, n };
};
