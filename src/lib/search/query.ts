import { IMAGE_LINE_RE, imageLinesAsText } from '@/lib/blocks/imageLines';
import { getDb } from '@/lib/db/client';
import { t } from '@/lib/i18n';

// Full-text search over blocks (PLAN_EN.md §9.10 / Phase 7). Purely local — this
// module only ever touches SQLite, never the network.
//
// Two paths, picked by query length:
//   - ≥3 characters → SQLite FTS5 over the `blocks_fts` trigram index, bm25-ranked.
//   - 1–2 characters → a LIKE scan over `blocks`. The trigram tokenizer cannot index
//     a token shorter than 3 chars, so a 2-character Chinese word ("结论", "方案")
//     would otherwise match nothing. The scan is cheap at personal-database scale.
//
// P32-6: several words are looked for one by one, by the same rules as the AI's search
// (`search_blocks` in mcp.rs). Both are held to fixtures/terms.json; change one, change the other.
// ⚠️ One thing differs on purpose (P32-13b, 第 417 条): here an English word counts from its start —
// 「recommen」 already finds 「recommendation」, the words themselves first. The AI's stays whole words.

const SEARCH_LIMIT = 60;

/** 一次最多找几个词。⚠️ 和 mcp.rs 的 SEARCH_MAX_TERMS 同一个数。 */
const MAX_TERMS = 6;

// Per-line display cap. A captured block is often a single very long line (a
// paragraph pasted with no newlines); past this width the hit line is windowed
// around the keyword instead of dumping the whole line into the overlay.
const LINE_CAP = 120;
const WINDOW_PAD_BEFORE = 48;

/** 找上下文时最多越过几行空白。markdown 段落之间通常只隔一行，两行足够，
 *  再远就是另一段的事了。 */
const SKIP_BLANK_LINES = 2;

export type SearchField = 'content' | 'annotation';

export interface SearchSnippetLine {
  text: string;
  isHit: boolean;
  // Hit line only: [start, end) of the keyword within `text`, for highlighting.
  match?: { start: number; end: number };
}

// v2.9 §9.10 / §19.17: every position the query matches within a hit block, used
// for in-block <mark> rendering and ProjectFindBar stepping. Offsets are
// UTF-16 character indices into the field's text, ordered by field then by
// appearance (content offsets first, then annotation offsets).
export interface HitOffset {
  field: SearchField;
  start: number;
  end: number;
}

/** 一段字，和里面对上的几处（按先后）。 */
export interface PassageLine {
  text: string;
  isHit: boolean;
  marks: { start: number; end: number }[];
}

export interface SearchHit {
  blockId: string;
  threadId: string;
  threadTitle: string;
  workspaceId: string;
  workspaceTitle: string;
  createdAt: number;
  field: SearchField; // which field the keyword was found in
  snippet: SearchSnippetLine[]; // up to 3 lines: hit line ± one line of context
  /** 选中这一条时换成它：命中所在的整段（P32-8，见 `buildPassage`）。 */
  passage: PassageLine[];
  // All literal substring matches across both fields. The snippet is for the
  // search-result preview; these drive in-block highlighting + navigation.
  hitOffsets: HitOffset[];
  /** 这一条里没有的词（搜了几个词、只对上一部分时）。全都有就是空的。 */
  missingTerms: string[];
  /** ⭐ S8：这一块**整体**是什么，一句话。null = 还没有人写过。
   *  ⚠️ 片段说的是「字在哪儿对上的」，这一句说的是「它们是什么的一部分」。 */
  gist: string | null;
}

/** 一条命中里「对上的那一行」的文字。⭐ 2026-08-27 从 InBlockNavigator 搬到这里，因为右侧
 *  刻度的悬浮预览也要用同一行 —— 两处各写一遍的话，两处会慢慢长得不一样。
 *
 *  ⚠️ 2026-08-27 晚：兜底那一步要**跳过空行**。命中行找不到的时候（FTS 对上了但没有逐字
 *  的子串），原来直接拿 `snippet[0]`，而块正文常常是「段落 + 空行 + 段落」，`snippet[0]`
 *  正好是那个空行 ⇒ 「所有匹配」那张单子上就出现一条**什么字都没有**的结果。 */
export const hitLine = (hit: Pick<SearchHit, 'snippet'>): string => {
  const line =
    hit.snippet.find((l) => l.isHit) ??
    hit.snippet.find((l) => l.text.trim().length > 0) ??
    hit.snippet[0];
  return (line?.text ?? '').trim();
};

/** 预览里那一小段字：**从命中词往前一点点开始**，并且带回命中词在这段字里的位置。
 *
 *  ⭐ 2026-08-27 第二轮（Ocean:「预览的文字需要从搜索命中的那句话开始，必须能看到命中词」）。
 *  ⚠️ 为什么不能直接用 `hitLine()`：那一句是**整行**，而且 `.trim()` 过 —— 命中词可能落在
 *  第 80 个字上，预览卡只放得下前 60 个字，于是卡片上一个高亮都看不见；trim 还会让偏移量
 *  整体错位，画不出 `<mark>`。这里改成从命中往前留几个字开始切，并把偏移量跟着挪。 */
export interface HitLead {
  text: string;
  /** 命中词在 `text` 里的位置。null = 这一条没有逐字命中（FTS 对上了但没有子串）。 */
  match: { start: number; end: number } | null;
}

/** 命中词前面留几个字，好让它不贴着卡片左边。 */
const LEAD_CHARS = 6;

export const hitLead = (hit: Pick<SearchHit, 'snippet'>, max: number): HitLead => {
  const line = hit.snippet.find((l) => l.isHit);
  if (!line?.match) {
    // 没有逐字命中：退回第一行**有字的**（⛔ 不是 snippet[0]，那可能是空行）。
    const fallback = hit.snippet.find((l) => l.text.trim().length > 0)?.text ?? '';
    return { text: fallback.trim().slice(0, max), match: null };
  }
  const from = Math.max(0, line.match.start - LEAD_CHARS);
  const lead = from > 0 ? '…' : '';
  const text = lead + line.text.slice(from, from + max);
  // 前面掐掉了 `from` 个字，又补了 `lead` 那一个 → 偏移量差这么多。
  const shift = from - lead.length;
  const start = line.match.start - shift;
  const end = Math.min(text.length, line.match.end - shift);
  return { text, match: start >= 0 && end > start ? { start, end } : null };
};

interface Row {
  /** 几个词一起搜时才有：第 i 个词在这一块里（或者在项目名、工作区名里）是 1，没有是 0。 */
  [has: `has${number}`]: number;
  block_id: string;
  thread_id: string;
  content: string;
  annotation: string | null;
  created_at: number;
  thread_title: string;
  workspace_id: string;
  workspace_title: string;
  gist: string | null;
}

// Window a long hit line so the keyword stays visible with some context on each
// side. Short lines pass through untouched.
const windowHitLine = (line: string, matchStart: number, matchLen: number): SearchSnippetLine => {
  if (line.length <= LINE_CAP) {
    return { text: line, isHit: true, match: { start: matchStart, end: matchStart + matchLen } };
  }
  let winStart = Math.max(0, matchStart - WINDOW_PAD_BEFORE);
  const winEnd = Math.min(line.length, winStart + LINE_CAP);
  winStart = Math.max(0, winEnd - LINE_CAP); // pull the start back if we hit the end
  const lead = winStart > 0 ? '…' : '';
  const trail = winEnd < line.length ? '…' : '';
  const start = matchStart - winStart + lead.length;
  return {
    text: lead + line.slice(winStart, winEnd) + trail,
    isHit: true,
    match: { start, end: start + matchLen },
  };
};

const contextLine = (raw: string): SearchSnippetLine => {
  // P7 验收第一轮（图文混排）: a picture line reads `[图片] caption` in a result, never its id.
  const line = imageLinesAsText(raw, t('图片'));
  return { text: line.length <= LINE_CAP ? line : line.slice(0, LINE_CAP) + '…', isHit: false };
};

/** The hit line when it is a picture line: `[图片] caption`, the match kept when it falls in the
 *  caption (and dropped when the query hit the line's hidden part). */
const pictureHitLine = (line: string, matchStart: number, matchLen: number): SearchSnippetLine | null => {
  const m = IMAGE_LINE_RE.exec(line);
  if (!m) return null;
  const caption = m[1]!;
  const lead = caption.length - caption.trimStart().length;
  const inCaption = matchStart - 2 - lead; // `![` comes first
  const shown = imageLinesAsText(line, t('图片'));
  const prefix = shown.length - caption.trim().length;
  if (inCaption >= 0 && inCaption + matchLen <= caption.trim().length) {
    return windowHitLine(shown, prefix + inCaption, matchLen);
  }
  return { ...contextLine(line), isHit: true };
};

/** 搜索框里那句话是几个词：空白切开（全角空格也算），同一个词只算一次（不分大小写）。 */
export const splitTerms = (raw: string): string[] => {
  const terms: string[] = [];
  for (const word of raw.split(/\s+/)) {
    if (word && !terms.some((t) => t.toLowerCase() === word.toLowerCase())) terms.push(word);
  }
  return terms.slice(0, MAX_TERMS);
};

/** 纯英文数字的词从一个词的开头对上才算：搜 plan 有 plans，没有 implant。别的（中文、带符号的）按片段。 */
const isLatinWord = (term: string): boolean => /^[a-z0-9]([ -~]*[a-z0-9])?$/i.test(term);

/** `term` 从 `from` 起第一次出现在哪；没有是 -1。⚠️ `lower` 是已经变成小写的正文。 */
const indexOfTerm = (lower: string, term: string, from = 0): number => {
  const needle = term.toLowerCase();
  const glued = (i: number): boolean => isLatinWord(term) && /[a-z0-9]/.test(lower.charAt(i));
  let at = lower.indexOf(needle, from);
  while (at >= 0 && glued(at - 1)) at = lower.indexOf(needle, at + 1);
  return at;
};

/** 几个词在 `text` 里的每一处，按先后排。叠在一起的（「推荐」和「推荐信」）并成一处。 */
const findAllOffsets = (text: string, terms: readonly string[], field: SearchField): HitOffset[] => {
  const lower = text.toLowerCase();
  const found: HitOffset[] = [];
  for (const term of terms) {
    let at = indexOfTerm(lower, term);
    while (at >= 0) {
      found.push({ field, start: at, end: at + term.length });
      at = indexOfTerm(lower, term, at + term.length);
    }
  }
  const out: HitOffset[] = [];
  for (const hit of found.sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && hit.start < last.end) last.end = Math.max(last.end, hit.end);
    else out.push(hit);
  }
  return out;
};

// Pure: given a matched block's text fields and the raw query, locate the word that comes
// first and return the hit line plus one line of context above and below (PLAN_EN.md
// §9.10). Exported for unit testing.
export const buildSnippet = (
  content: string,
  annotation: string | null,
  query: string,
): { field: SearchField; snippet: SearchSnippetLine[] } => {
  // Prefer the content; fall back to the annotation only when no word of the query is
  // in the content (the block may have matched FTS via either column).
  const [hit] = buildHitOffsets(content, annotation, query);
  const field = hit?.field ?? 'content';
  const lines = (field === 'annotation' ? annotation! : content).split('\n');

  // Keyword not present as a literal substring (rare — e.g. a Unicode case-folding
  // edge the JS search can't reproduce): degrade to the first lines of the block.
  // ⚠️ 前三行**里非空的那三行**，⛔ 不是「前三行」—— 见下面 neighbour() 那段。
  if (!hit) {
    return { field, snippet: lines.filter((l) => l.trim().length > 0).slice(0, 3).map(contextLine) };
  }
  const hitIndex = hit.start;
  const hitLength = hit.end - hit.start;

  // Map the flat hit offset onto its line. A word has no white space in it, so the
  // match always sits within one line's text.
  let lineStart = 0;
  let hitLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const len = lines[i]!.length;
    if (hitIndex < lineStart + len) {
      hitLine = i;
      break;
    }
    lineStart += len + 1; // +1 for the consumed '\n'
  }

  // 上下各一行「有字的」邻居。
  //
  // ⚠️⚠️ 2026-08-27（Ocean:「搜索结果先是空白，按上下键才看得到文本」）：原来这里是
  // `lines[hitLine - 1]` 和 `lines[hitLine + 1]`，**照搬相邻那一行，空行也照搬**。
  // 而块正文是 markdown：段落之间就是靠空行分开的，所以命中落在第二段开头时，
  // 上一行必然是空的 ⇒ 结果卡片第一行画出来是一条**空白**（`renderLine` 把空串画成
  // `' '`，占一行高），要往下看第二行才看得到字。拿真库量过：一个常见词的 60 条命中里
  // **22 条**第一行是空的。
  // ⇒ 越过空行，找最近的那一行有字的。⛔ 不是「删掉空行」那么简单 —— 删了就没有上下文了。
  const neighbour = (from: number, step: -1 | 1): SearchSnippetLine | null => {
    // 最多越过 SKIP_BLANK_LINES 行空白：再远就不是这一句的上下文了，是另一段。
    for (let i = from + step, hops = 0; i >= 0 && i < lines.length && hops <= SKIP_BLANK_LINES; i += step, hops++) {
      const text = lines[i]!;
      if (text.trim().length > 0) return contextLine(text);
    }
    return null;
  };

  const snippet: SearchSnippetLine[] = [];
  const above = neighbour(hitLine, -1);
  if (above) snippet.push(above);
  snippet.push(
    pictureHitLine(lines[hitLine]!, hitIndex - lineStart, hitLength) ??
      windowHitLine(lines[hitLine]!, hitIndex - lineStart, hitLength),
  );
  const below = neighbour(hitLine, 1);
  if (below) snippet.push(below);
  return { field, snippet };
};

/** 几个词在这一块里的每一处：正文在前，批注在后。 */
export const buildHitOffsets = (
  content: string,
  annotation: string | null,
  query: string,
): HitOffset[] => {
  const terms = splitTerms(query);
  return [
    ...findAllOffsets(content, terms, 'content'),
    ...(annotation ? findAllOffsets(annotation, terms, 'annotation') : []),
  ];
};

/** 展开时词前面最多留几行。那一段最多画 12 行（SearchResultItem），词在里面就一定看得见。 */
const ROWS_BEFORE = 6;
/** 词自己那一行就很长：它前面最多留几个字，和整段最多几个字。后一个 12 行怎么也放不下，只为不去画看不见的。 */
const CHARS_BEFORE = 240;
const PASSAGE_CAP = 1600;

/** 这几个字大概占几行。一行放得下 45 个汉字，按 40 个算，宁可多算；英文数字算半个。 */
const rowsOf = (text: string): number =>
  Math.max(1, Math.ceil(text.replace(/[^\x00-\xff]/g, 'xx').length / 80));

/** 选中的那条结果展开看的（P32-8）：命中所在的整段（空行到空行），里面每一处都标。收着时看得到、又不在
 *  这一段里的上下文还留着，好让展开只会变多。 */
export const buildPassage = (content: string, annotation: string | null, query: string): PassageLine[] => {
  const { field, snippet } = buildSnippet(content, annotation, query);
  const terms = splitTerms(query);
  const mark = (text: string): PassageLine['marks'] =>
    findAllOffsets(text, terms, field).map(({ start, end }) => ({ start, end }));
  const context = (l: SearchSnippetLine): PassageLine => ({ text: l.text, isHit: false, marks: mark(l.text) });
  const [hit] = buildHitOffsets(content, annotation, query);
  if (!hit) return snippet.map(context);

  const source = field === 'annotation' ? annotation! : content;
  const lines = source.split('\n');
  const above = source.slice(0, hit.start).split('\n');
  const at = above.length - 1;
  const has = (i: number): boolean => (lines[i] ?? '').trim() !== '';
  let first = at;
  for (let rows = rowsOf(above[at]!); has(first - 1); first--) {
    rows += rowsOf(lines[first - 1]!);
    if (rows > ROWS_BEFORE) break;
  }

  let text = '';
  const marks: PassageLine['marks'] = [];
  for (let i = first; has(i) && text.length < CHARS_BEFORE + PASSAGE_CAP; i++) {
    const line = lines[i]!;
    const caption = IMAGE_LINE_RE.exec(line)?.[1]!.trim();
    const words = caption ?? line;
    const shown = caption === undefined ? line : imageLinesAsText(line, t('图片'));
    if (text) text += '\n';
    const shift = text.length + shown.length - words.length;
    marks.push(...mark(words).map((m) => ({ start: m.start + shift, end: m.end + shift })));
    text += shown;
  }
  const from = first === at ? Math.max(0, (marks[0]?.start ?? 0) - CHARS_BEFORE) : 0;
  const to = Math.min(text.length, from + PASSAGE_CAP);
  const lead = from > 0 || has(first - 1) ? '…' : '';
  const passage: PassageLine = {
    text: lead + text.slice(from, to) + (to < text.length ? '…' : ''),
    isHit: true,
    marks: marks
      .filter((m) => m.end <= to)
      .map((m) => ({ start: m.start - from + lead.length, end: m.end - from + lead.length })),
  };
  const line = snippet.findIndex((l) => l.isHit);
  return [
    ...(has(at - 1) ? [] : snippet.slice(0, line).map(context)),
    passage,
    ...(has(at + 1) ? [] : snippet.slice(line + 1).map(context)),
  ];
};

/** One block's matches for the find bar (P1B A3 「在本项目里查找」) — the fields of a SearchHit
 *  that do not depend on which project or workspace the block sits in. */
export type BlockHit = Pick<
  SearchHit,
  'blockId' | 'threadId' | 'field' | 'snippet' | 'hitOffsets' | 'missingTerms'
>;

/** 「在本项目里查找」: the same match rule as `search` (buildSnippet + buildHitOffsets), run over
 *  one project's blocks in the order given — the feed's timeline order. Blocks with no literal
 *  hit are left out: they have no 处 to step to.
 *  ⚠️ Not the FTS query: its LIMIT 60 is over the whole library, so a long project would be cut
 *  short and 「第 i / N 处」 would count wrong.
 *
 *  P32-6：搜了几个词时，有哪一块几个词都有，就只走这样的块；一块都没有，才走只有一部分的。
 *  `names` = 这个项目的名字和它工作区的名字：名字里有的词算每一块都有，和全库搜索一样。 */
export const hitsInBlocks = (
  blocks: readonly { id: string; threadId: string; content: string; annotation: string | null }[],
  raw: string,
  names: readonly string[] = [],
): BlockHit[] => {
  const within = (texts: readonly string[]) => {
    const lower = texts.map((text) => text.toLowerCase());
    return (term: string): boolean => lower.some((text) => indexOfTerm(text, term) >= 0);
  };
  const unnamed = splitTerms(raw).filter((term) => !within(names)(term));
  const out: BlockHit[] = [];
  for (const b of blocks) {
    const hitOffsets = buildHitOffsets(b.content, b.annotation, raw);
    if (hitOffsets.length === 0) continue;
    const { field, snippet } = buildSnippet(b.content, b.annotation, raw);
    const inBlock = within([b.content, b.annotation ?? '']);
    const missingTerms = unnamed.filter((term) => !inBlock(term));
    out.push({ blockId: b.id, threadId: b.threadId, field, snippet, hitOffsets, missingTerms });
  }
  const whole = out.filter((hit) => hit.missingTerms.length === 0);
  return whole.length > 0 ? whole : out;
};

// Wrap a query as an FTS5 phrase literal: doubled quotes, surrounding quotes. A
// quoted phrase is always valid FTS5 syntax and forces a contiguous (substring)
// trigram match rather than a loose AND of individual trigrams.
const ftsPhrase = (raw: string): string => `"${raw.replace(/"/g, '""')}"`;

// Escape the SQL LIKE wildcards so a literal `%`/`_`/`\` in the query stays literal.
const escapeLike = (raw: string): string => raw.replace(/[\\%_]/g, (c) => `\\${c}`);

// ⭐ S8（§2.S8）：`b.gist` 一起取 —— 用户和 AI 在这一屏上撞的是同一件事：
// 一个 2,000 字的长块只还得回一个命中片段，还不出这块整体是什么。
const SELECT_COLS = `b.id AS block_id, b.thread_id, b.content, b.annotation, b.created_at,
         t.title AS thread_title, t.workspace_id, w.title AS workspace_title, b.gist`;

// Threads/workspaces are soft-deleted (their blocks are not), so a hit inside a deleted
// thread is excluded.
const JOIN = `JOIN threads t ON t.id = b.thread_id
  JOIN workspaces w ON w.id = t.workspace_id`;
const LIVE = 't.deleted_at IS NULL AND w.deleted_at IS NULL';

/** 边拼 SQL 边收参数：`bind(v)` 记下这个值，还回它在 SQL 里的写法。 */
const binder = () => {
  const params: string[] = [];
  return { params, bind: (value: string): string => `$${params.push(value)}` };
};
type Bind = ReturnType<typeof binder>['bind'];

/** 这一块自己的字。⚠️ 批注是 NULL 时要当成空的：NULL 参与 OR 和加法，整条都会变成 NULL。 */
const OWN = ['b.content', "IFNULL(b.annotation, '')"];

/** SQL：`cols` 里有这个词。英文那一半是 `indexOfTerm` 的规矩写成 GLOB —— 头尾各垫一个空格，词的前面
 *  不许是英文数字；`whole` = 后面也不许，整个词对上，只用来排先后。 */
const holds = (term: string, cols: readonly string[], bind: Bind, whole = false): string => {
  if (!isLatinWord(term)) {
    const p = bind(`%${escapeLike(term)}%`);
    return `(${cols.map((c) => `${c} LIKE ${p} ESCAPE '\\'`).join(' OR ')})`;
  }
  const p = bind(`*[^a-z0-9]${term.toLowerCase().replace(/[*?[]/g, '[$&]')}${whole ? '[^a-z0-9]' : ''}*`);
  return `(${cols.map((c) => `(' ' || lower(${c}) || ' ') GLOB ${p}`).join(' OR ')})`;
};

// Count by codepoint — trigram's "3 characters" is codepoints, and an astral
// character (emoji) is 2 UTF-16 units but 1 codepoint.
const isIndexed = (term: string): boolean => [...term].length >= 3;

/** SQL：这一块自己的字里有这个词。 */
const inBlock = (term: string, bind: Bind): string => {
  if (!isIndexed(term)) return holds(term, OWN, bind);
  const fts = `b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ${bind(ftsPhrase(term))})`;
  return isLatinWord(term) ? `(${fts} AND ${holds(term, OWN, bind)})` : fts;
};

const oneTermSql = (term: string, bind: Bind): string => {
  const wholeFirst = isLatinWord(term) ? `${holds(term, OWN, bind, true)} DESC, ` : '';
  return isIndexed(term)
    ? `SELECT ${SELECT_COLS}
  FROM blocks_fts
  JOIN blocks b ON b.rowid = blocks_fts.rowid
  ${JOIN}
  WHERE blocks_fts MATCH ${bind(ftsPhrase(term))} AND ${LIVE}
    ${isLatinWord(term) ? `AND ${holds(term, OWN, bind)}` : ''}
  ORDER BY ${wholeFirst}rank
  LIMIT ${SEARCH_LIMIT}`
    : `SELECT ${SELECT_COLS}
  FROM blocks b
  ${JOIN}
  WHERE ${holds(term, OWN, bind)} AND ${LIVE}
  ORDER BY ${wholeFirst}b.created_at DESC
  LIMIT ${SEARCH_LIMIT}`;
};

/** 先后（P32 任务 5，和 mcp.rs 的 `Terms::rank` 一样）：几个词照打的顺序连着写在一起的（中间有没有
 *  空格都算）→ 几个词都有的 → 只有一部分的，有得多的在前。同一档里整个词对上的多的在前（13b，只有
 *  这边），再是新的在前。
 *  ⚠️ `MATERIALIZED`：每个词对每一块只问一次。不写的话 SQLite 会把那些条件在筛选和排序里各算
 *  一遍，12 MB 的库上慢一倍。 */
const severalTermsSql = (raw: string, terms: readonly string[], bind: Bind): string => {
  const typed = raw.trim().split(/\s+/);
  const together = [typed.join(' '), typed.join('')].map((s) => inBlock(s, bind)).join(' OR ');
  const names = ['t.title', 'w.title'];
  const asked = terms.map((term, i) => `${inBlock(term, bind)} AS own${i}, ${holds(term, names, bind)} AS named${i}`);
  const has = terms.map((_, i) => `(own${i} OR named${i})`);
  const count = has.join(' + ');
  // 中文没有「整个词」，对上就算。
  const whole = terms.map((term, i) => (isLatinWord(term) ? holds(term, [...OWN, ...names], bind, true) : has[i]));
  return `WITH m AS MATERIALIZED (
    SELECT b.rowid AS rid, (${together}) AS together, ${asked.join(', ')}
    FROM blocks b
    ${JOIN}
    WHERE ${LIVE}
  )
  SELECT ${SELECT_COLS}, ${has.map((h, i) => `${h} AS has${i}`).join(', ')}
  FROM m
  JOIN blocks b ON b.rowid = m.rid
  ${JOIN}
  WHERE ${terms.map((_, i) => `own${i}`).join(' OR ')}
  ORDER BY (${count} = ${terms.length} AND together) DESC, ${count} DESC, ${whole.join(' + ')} DESC,
    b.created_at DESC, b.rowid DESC
  LIMIT ${SEARCH_LIMIT}`;
};

const toHit = (r: Row, query: string, missingTerms: string[]): SearchHit => {
  const { field, snippet } = buildSnippet(r.content, r.annotation, query);
  return {
    blockId: r.block_id,
    threadId: r.thread_id,
    threadTitle: r.thread_title,
    workspaceId: r.workspace_id,
    workspaceTitle: r.workspace_title,
    createdAt: r.created_at,
    field,
    snippet,
    passage: buildPassage(r.content, r.annotation, query),
    gist: r.gist ?? null,
    hitOffsets: buildHitOffsets(r.content, r.annotation, query),
    missingTerms,
  };
};

// Search every block (content + annotation) across all non-deleted threads.
export const search = async (raw: string): Promise<SearchHit[]> => {
  const terms = splitTerms(raw);
  if (terms.length === 0) return [];
  const { params, bind } = binder();
  const several = terms.length > 1;
  const sql = several ? severalTermsSql(raw, terms, bind) : oneTermSql(terms[0]!, bind);
  const db = await getDb();
  const rows = await db.select<Row[]>(sql, params);
  return rows.map((r) => toHit(r, raw, several ? terms.filter((_, i) => !r[`has${i}`]) : []));
};
