import type { RepoBlock, RepoCheckScan, RepoFiles, RepoLine } from '@/lib/ai/compress';
import { locateQuote } from '@/lib/blocks/quoteFold';
import { wouldOverwriteRelation } from '@/lib/blocks/staleGuards';
import { createBlock, listBlocksByThread, replaceBlock, setBlockSupersession, setCorrectedQuote, type Block } from '@/lib/db/blocks';
import { setThreadAiSummary } from '@/lib/db/threads';
import { closeSuggestedLine } from '@/lib/engine/followUpReviewActions';
import { markFolderSynced } from '@/lib/folders/api';
import { t } from '@/lib/i18n';

// P16-4 —— 对照仓库的结果，用户在过期检测页上点了之后做的事（P9Y 任务书 §3.6 d；Ocean 11-09 第 267、275、276 条）。
// Rust 已经过了逐字闸（api_engine.rs `gate_repo_check`）：两句原话都对得上。这里只照用户的选择写库：
//
//   * 被推翻的块：「更正一处」（新的一方标成更正了旧块，旧块一个字不动）/「整条取代」（旧块退役、记住被谁取代）/「不动」。
//     新的一方是项目里另一块时就用那一块；是仓库里的一份（现状文件、提交标题、改动列表）时，先把那句原话存成一块
//     新块 —— 来源写「仓库 · <那一份>」，在 pack 里读作 📖 来源材料 —— 再连上关系。这一步就是
//     DISCOVERED-20261025-2「现状文件当不了新的一方」的修法。同一句只存一次，来源写到小节（P32 任务 11）。
//   * 前提没了的跟进行：「关掉」（和跟进结果卡同一个动作，⌘Z 能撤回）/「留着」。
//   * 对不上的 AI 摘要：「换成这句」（仍记作 AI 写的，以后 AI 还能再改）/「不用」。用户自己写的摘要 Rust 就没提。
//
// 全部处理完（包括一条都没有的那一次）算「对过了」：推这个工作区的同步游标（P9Y：「以后『对照仓库』的结果处理完
// 也算」）。

export type RepoAction = 'merge' | 'retire' | 'keep' | 'close' | 'apply';

/** 一次对照仓库的结果和用户已经点过的几条。键：`b<下标>` 块、`f<下标>` 跟进行、`s` 摘要。 */
export interface RepoCheckSession {
  scan: RepoCheckScan;
  /** 跑那一刻这个项目的块 —— 块号换块 id。 */
  blocks: Block[];
  decided: Record<string, RepoAction>;
  startedAt: number;
  /** 已经推过同步游标了。 */
  synced: boolean;
}

/** 这一次结果里所有要用户定的条目的键。 */
export const repoKeys = (scan: RepoCheckScan): string[] => [
  ...scan.blocks.map((_, i) => `b${i}`),
  ...scan.followUps.map((_, i) => `f${i}`),
  ...(scan.summary ? ['s'] : []),
];

export const repoAllDecided = (s: RepoCheckSession): boolean => repoKeys(s.scan).every((k) => k in s.decided);

// ---- 仓库那一句，放回它自己的文件里看（P32 任务 11，DISCOVERED-20261117-6） ----

const HEADING = /^(#{1,6})\s+(.*?)[\s#]*$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)、])\s+/;
const COLON_END = /[:：][\s*_`]*$/;
/** 一句说完的地方，连着后面的引号、括号。半角的后面要是行尾、或者空一格起了新的一句才算（`v1.5`、`e.g. x` 不算）。 */
const SENTENCE_END = /(?:[。！？]|[.!?](?=[*_`"')\]]*(?:\s*$|\s+[^\sa-z])))[*_`"'”’」』）)\]]*/;
const QUOTE_CAP = 200;
const SECTION_CAP = 30;

const cap = (s: string, n: number): string => {
  const chars = [...s];
  return chars.length <= n ? s : `${chars.slice(0, n - 1).join('')}…`;
};

/** 引文在文件里的位置。出现不止一次：只有一处是自己占一行的，就是那一处；不然认不出是哪一处，当没找到（-1）。 */
const placeOf = (quote: string, file: string): number => {
  const all: number[] = [];
  for (let at = locateQuote(file, quote); at >= 0; at = locateQuote(file, quote, at + 1)) all.push(at);
  if (all.length < 2) return all[0] ?? -1;
  const alone = all.filter((at) => {
    const end = file.indexOf('\n', at + quote.length);
    return (
      /^[\s#>*+_`-]*$/.test(file.slice(file.lastIndexOf('\n', at - 1) + 1, at)) &&
      /^[\s*_`]*[:：]?[\s*_`]*$/.test(file.slice(at + quote.length, end < 0 ? undefined : end))
    );
  });
  return alone.length === 1 ? alone[0]! : -1;
};

/** 引文至少是一句完整的话：引到的是标题、或者停在冒号上，就接着带上下面的内容，到第一句说完为止，一共最多 200 字。 */
export const wholeSentence = (quote: string, file: string): string => {
  const q = quote.trim();
  const at = placeOf(q, file);
  if (at < 0 || [...q].length >= QUOTE_CAP) return quote;
  const end = at + q.length;
  const lineAt = file.lastIndexOf('\n', end - 1) + 1;
  const [own = '', ...below] = file.slice(lineAt).split('\n');
  const rest = own.slice(end - lineAt).replace(/^[*_`]+/, '');
  const level = HEADING.exec(own)?.[1]!.length ?? 0;
  if (!level && !COLON_END.test(q) && !/^\s*[:：][\s*_`]*$/.test(rest)) return quote;

  let more = '';
  let said = false; // 接上来的里头有正文了（标题、又停在冒号上的，都还不算）
  const take = (line: string): boolean => {
    const mark = LIST_ITEM.exec(line)?.[0].length ?? 0;
    const stop = SENTENCE_END.exec(line.slice(mark));
    more += stop ? line.slice(0, mark + stop.index + stop[0].length) : line;
    if (line.trim()) said = stop !== null || !COLON_END.test(line);
    return stop !== null;
  };
  let done = !level && take(rest);
  for (const line of below) {
    if (done) break;
    const h = HEADING.exec(line);
    if (said && (!line.trim() || h || LIST_ITEM.test(line))) break; // 上一行没写句号，到行尾就说完了
    if (h && (!level || h[1]!.length <= level)) break; // 这一节到头了
    more += '\n';
    if (h) more += line;
    else done = take(line);
  }
  if (!said) return quote;
  const whole = cap(`${q}${more}`.replace(/\n\s*\n/g, '\n').trimEnd(), QUOTE_CAP);
  return whole.split('**').length % 2 === 0 ? `${whole}**` : whole; // 停在一段加粗的中间：把它收上
};

/** 引文在哪一节：它上面最近的一个标题（引的就是标题，就是它自己）。没有、或者认不出是哪一处 = null。 */
export const sectionOf = (quote: string, file: string): string | null => {
  const at = placeOf(quote.trim(), file);
  if (at < 0) return null;
  let title: string | null = null;
  let code = false; // 代码块里的「# 注释」不是标题
  let from = 0;
  for (const line of file.split('\n')) {
    if (from > at) break;
    if (/^\s*(?:```|~~~)/.test(line)) code = !code;
    title = (!code && HEADING.exec(line)?.[2]) || title;
    from += line.length + 1;
  }
  return title && cap(title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim(), SECTION_CAP);
};

/** Rust 交回来的一条（它只核过引文对得上）→ 引文补成整句、写明在哪一节、文件名写全路径。
 *  ⭐ 结果一回来就补，界面上给人看的和存进库的是同一句。新的一方是一块（「#15」）的，文件里没有它，原样回去。 */
export const quoteInFile = <T extends { from: string; quoteNew: string }>(
  item: T,
  files: RepoFiles,
): T & { section: string | null } => {
  const from = item.from.trim();
  // 和 Rust 认文件是同一个规矩（`gate_repo_check`）：先按路径，只写了文件名也认。
  const [name, text] = files.find(([n]) => n === from) ?? files.find(([n]) => n.split('/').pop() === from) ?? [item.from, ''];
  return { ...item, from: name, quoteNew: wholeSentence(item.quoteNew, text), section: sectionOf(item.quoteNew, text) };
};

/** 一整次对照的结果。⚠️ 文件正文到这里为止，不跟着结果留在内存里。 */
export const quotesInPlace = ({ files = [], ...scan }: RepoCheckScan): RepoCheckScan => ({
  ...scan,
  blocks: scan.blocks.map((b) => quoteInFile(b, files)),
  followUps: scan.followUps.map((f) => quoteInFile(f, files)),
});

/** 新的一方那一块：项目里另一块，或者仓库里的那句原话存成的一块。
 *  P16-4 验收（11-10 Ocean「来源全部都是：仓库 · 提交标题，没看懂什么意思，写的清楚一点」）：来源和开头那句都说出是哪个
 *  文件夹、是它的哪一样（提交记录 / 改动的文件 / 哪一份文件）。`folder` = 连着的文件夹的名字。
 *  ⭐ P32 任务 11：一句原文在一个项目里只存一次。已经存过就用那一块 —— 取代没有数量限制；更正一块只能更正一处
 *  （`ref_block_id` 只有一格），那一块的已经用掉了，就再加一块只写「同一句，见 #12」的。
 *  ⚠️ 只在这个项目里找：退役的旧块不进打包，新的那句要是只在别的项目里，这个项目的包里就没有它了。 */
const newerBlockFor = async (
  threadId: string,
  item: RepoBlock,
  bySeq: Map<number, Block>,
  folder: string | null,
  older: Block,
  action: 'merge' | 'retire',
): Promise<Block | null> => {
  const m = /^#\s*(\d+)$/.exec(item.from.trim());
  if (m) return bySeq.get(Number(m[1])) ?? null;
  const name = item.from === 'commits' ? t('提交记录') : item.from === 'changes' ? t('改动过的文件') : item.from;
  const where = folder || t('关联的文件夹');
  const quote = item.quoteNew;
  const content =
    item.from === 'commits'
      ? t('「{folder}」最近的一次提交中写道：\n\n{quote}', { folder: where, quote })
      : item.from === 'changes'
        ? t('「{folder}」自上次检查以来改动过的文件：\n\n{quote}', { folder: where, quote })
        : t('「{folder}」中的 {name} 现在写的是：\n\n{quote}', { folder: where, name, quote });
  // ⚠️ 来源里的「· MCP」是「这一块是 AI 写进来的」那个记号（isMcpSource，SQL 和 mcp.rs 也各认一遍）——
  // 文件或者小节正好叫 MCP 时，别让用户的仓库被认成 AI。
  const label = (s: string): string => s.replace(/· MCP/g, '— MCP');
  const file = folder ? t('{folder} 仓库 · {name}', { folder, name }) : t('仓库 · {name}', { name });
  const stored = (await listBlocksByThread(threadId)).filter(
    (b) => b.id !== older.id && b.staleAt === null && b.source?.startsWith(label(file)),
  );
  const same = stored.find((b) => b.content === content);
  if (same && (action === 'retire' || !wouldOverwriteRelation(older, same))) return same;
  const body = same ? t('同一句，见 #{n}。', { n: same.seq ?? 0 }) : content;
  return (
    stored.find((b) => b.content === body && b.refBlockId === older.id) ??
    createBlock({
      threadId,
      content: body,
      annotation: item.why || null,
      source: label(item.section ? `${file} · ${item.section}` : file),
    })
  );
};

/** 一块被推翻的块上的「更正一处」/「整条取代」。返回 false = 做不了（块不在了 / 关系会被覆盖），已经说过为什么。 */
export const decideRepoBlock = async (
  threadId: string,
  item: RepoBlock,
  action: 'merge' | 'retire',
  blocks: Block[],
  say: (msg: string) => void,
  now = Date.now(),
  folder: string | null = null,
): Promise<boolean> => {
  const bySeq = new Map<number, Block>();
  for (const b of blocks) if (b.seq !== null) bySeq.set(b.seq, b);
  const older = bySeq.get(item.staleSeq);
  if (!older) {
    say(t('块 #{n} 已经不在了，所以这一条没法处理。', { n: item.staleSeq }));
    return false;
  }
  const fromBlock = /^#\s*\d+$/.test(item.from.trim());
  let newer: Block | null;
  if (fromBlock) {
    newer = await newerBlockFor(threadId, item, bySeq, folder, older, action);
    if (!newer) {
      say(t('块 {from} 已经不在了，所以这一条没法处理。', { from: item.from }));
      return false;
    }
    if (action === 'merge' && wouldOverwriteRelation(older, newer)) {
      say(t('#{n} 这个块已经指向了另一个块，而每个块只能有一条这样的关联。如果要改，请先清除那个块上现有的关联。', { n: newer.seq ?? 0 }));
      return false;
    }
  } else {
    // Only now, once the user has chosen: the repository's sentence becomes a block of the project.
    newer = await newerBlockFor(threadId, item, bySeq, folder, older, action);
    if (!newer) return false;
  }
  if (action === 'merge') {
    await setBlockSupersession(newer.id, older.id, 'corrects', now);
    await setCorrectedQuote(newer.id, item.quoteStale);
  } else {
    await replaceBlock(older.id, newer.id, now);
  }
  return true;
};

export const decideRepoLine = (threadId: string, title: string, item: RepoLine): Promise<void> =>
  closeSuggestedLine(threadId, title, { kind: 'line', itemId: item.itemId, line: item.line, verdict: 'suggest_close', why: item.why });

export const applyRepoSummary = (threadId: string, text: string): Promise<void> => setThreadAiSummary(threadId, text);

/** 「对过了」。 */
export const markRepoChecked = (workspaceId: string): Promise<void> => markFolderSynced(workspaceId);
