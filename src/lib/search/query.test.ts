import { createRequire } from 'node:module';
import type Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBlock, updateBlockAnnotation, updateBlockContent } from '@/lib/db/blocks';
import { __setTestDb } from '@/lib/db/client';
import schemaSql from '@/lib/db/schema.sql?raw';
import { createThread } from '@/lib/db/threads';
import { createWorkspace } from '@/lib/db/workspaces';
import { nextInText } from './findKey';
import sharedTerms from './fixtures/terms.json';
import { buildHitOffsets, buildPassage, buildSnippet, hitLead, hitsInBlocks, search, splitTerms, type SearchHit } from './query';

// node:sqlite is a Node builtin that Vite's transform pipeline won't resolve as a
// static import — load it via createRequire so the specifier stays opaque to Vite.
const { DatabaseSync } = createRequire(import.meta.url)(
  'node:sqlite',
) as typeof import('node:sqlite');
type Sqlite = InstanceType<typeof DatabaseSync>;

describe('buildSnippet', () => {
  it('returns the single line for a one-line block, keyword marked', () => {
    const { field, snippet } = buildSnippet('论文文献综述初稿', null, '文献');
    expect(field).toBe('content');
    expect(snippet).toHaveLength(1);
    expect(snippet[0]!.isHit).toBe(true);
    expect(snippet[0]!.match).toEqual({ start: 2, end: 4 });
  });

  it('includes one line of context above and below the hit line', () => {
    const text = 'line one\nthe keyword here\nline three';
    const { snippet } = buildSnippet(text, null, 'keyword');
    expect(snippet.map((l) => l.text)).toEqual([
      'line one',
      'the keyword here',
      'line three',
    ]);
    expect(snippet[0]!.isHit).toBe(false);
    expect(snippet[1]!.isHit).toBe(true);
    expect(snippet[2]!.isHit).toBe(false);
    expect(snippet[1]!.match).toEqual({ start: 4, end: 11 });
  });

  it('omits the missing neighbour when the hit is on the first line', () => {
    const { snippet } = buildSnippet('first hit\nsecond', null, 'hit');
    expect(snippet).toHaveLength(2);
    expect(snippet[0]!.isHit).toBe(true);
    expect(snippet[1]!.isHit).toBe(false);
  });

  // ⛔ 2026-08-27（Ocean:「搜索结果先是空白，按上下键才看得到文本」）。块正文是 markdown，
  // 段落之间隔一个空行 —— 命中落在第二段开头时，上一行就是那个空行，画出来是一条空白。
  it('跳过空行去找上下文，⛔ 不把空行当成一行上下文', () => {
    const text = '第一段的最后一句。\n\n这一段里有关键词。\n\n第三段开头。';
    const { snippet } = buildSnippet(text, null, '关键词');
    expect(snippet.map((l) => l.text)).toEqual([
      '第一段的最后一句。',
      '这一段里有关键词。',
      '第三段开头。',
    ]);
    // 一条都不许是空白 —— 这就是那个 bug 的判据。
    expect(snippet.every((l) => l.text.trim().length > 0)).toBe(true);
  });

  it('隔太远的段落就不当上下文了（最多越过两行空白）', () => {
    const text = '很远的一段。\n\n\n\n\n命中在这里。';
    const { snippet } = buildSnippet(text, null, '命中');
    expect(snippet).toHaveLength(1);
    expect(snippet[0]!.isHit).toBe(true);
  });

  it('逐字对不上时，前几行也要跳过空行', () => {
    // 空行开头 + 找不到逐字命中 ⇒ 原来 snippet[0] 就是那个空行。
    const { snippet } = buildSnippet('\n\n有字的第一行\n第二行', null, '对不上的词');
    expect(snippet.length).toBeGreaterThan(0);
    expect(snippet[0]!.text).toBe('有字的第一行');
  });

  it('falls back to the annotation when the content has no match', () => {
    const { field, snippet } = buildSnippet('some captured text', '我的批注里有关键词', '关键词');
    expect(field).toBe('annotation');
    expect(snippet[0]!.isHit).toBe(true);
    expect(snippet[0]!.match).toEqual({ start: 6, end: 9 });
  });

  it('matches case-insensitively', () => {
    const { snippet } = buildSnippet('The API Reference', null, 'api');
    expect(snippet[0]!.match).toEqual({ start: 4, end: 7 });
  });

  it('windows a very long hit line around the keyword', () => {
    const long = 'x'.repeat(300) + ' NEEDLE ' + 'y'.repeat(300);
    const hit = buildSnippet(long, null, 'NEEDLE').snippet[0]!;
    expect(hit.text.length).toBeLessThanOrEqual(122); // LINE_CAP + two ellipses
    expect(hit.text.startsWith('…')).toBe(true);
    expect(hit.text.endsWith('…')).toBe(true);
    expect(hit.text.slice(hit.match!.start, hit.match!.end)).toBe('NEEDLE');
  });

  it('falls back to the first lines when the keyword is not literally present', () => {
    const { snippet } = buildSnippet('alpha\nbeta\ngamma\ndelta', null, 'zzz');
    expect(snippet).toHaveLength(3);
    expect(snippet.every((l) => !l.isHit)).toBe(true);
  });

  // P7 验收第一轮（图文混排）：图片行在结果里读作「[图片] 注释」，⛔ 不露内部 id。
  it('shows a picture line as [image] caption, the match kept inside the caption', () => {
    const text = '两版界面\n![左边是 旧版 的样子](spool-image:abc)\n后面';
    const { snippet } = buildSnippet(text, null, '旧版');
    expect(snippet.map((l) => l.text)).toEqual(['两版界面', '[image] 左边是 旧版 的样子', '后面']);
    expect(snippet[1]!.match).toEqual({ start: 12, end: 14 });
    // 搜到的是那一行看不见的部分：照样算命中，但不画高亮，也不露 id。
    const hidden = buildSnippet(text, null, 'spool-image');
    expect(hidden.snippet[1]).toEqual({ text: '[image] 左边是 旧版 的样子', isHit: true });
    expect(buildSnippet('看\n![](spool-image:abc)', null, '看').snippet.map((l) => l.text)).toEqual(['看', '[image]']);
  });
});

// PLAN_EN.md §19.5: Phase 6 added inline content + annotation editing. The FTS5 sync
// triggers (schema.sql) are supposed to keep blocks_fts current on UPDATE — this
// exercises that path end to end against a real SQLite engine, so a broken trigger
// fails the build instead of silently making §9.10 search miss edited blocks.

type SqlValue = string | number | bigint | null | Uint8Array;

// The app's SQL uses $N placeholders; node:sqlite uses positional ?N.
const toNumbered = (sql: string): string => sql.replace(/\$(\d+)/g, '?$1');

// A node:sqlite-backed stand-in for @tauri-apps/plugin-sql's Database — just enough
// surface (execute / select) for the query and CRUD modules to run against the real
// schema, with no Tauri runtime.
const makeAdapter = (handle: Sqlite): Database =>
  ({
    execute: async (sql: string, params: unknown[] = []) => {
      const r = handle.prepare(toNumbered(sql)).run(...(params as SqlValue[]));
      return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
    },
    select: async (sql: string, params: unknown[] = []) =>
      handle.prepare(toNumbered(sql)).all(...(params as SqlValue[])),
  }) as unknown as Database;

describe('FTS index stays in sync after edits (§19.5)', () => {
  let sqlite: Sqlite;

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql); // applies the schema *and* its blocks_fts sync triggers
    __setTestDb(makeAdapter(sqlite));
  });

  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  // workspace → thread → block; search()'s FTS query joins through all three.
  const seedBlock = async (content: string, annotation: string | null = null) => {
    const ws = await createWorkspace('工作区');
    const thread = await createThread(ws.id, '脉络');
    const block = await createBlock({ threadId: thread.id, content, annotation });
    return block.id;
  };

  it('indexes a freshly inserted block (AFTER INSERT trigger)', async () => {
    const blockId = await seedBlock('蓝莓松饼的烘焙温度记录');
    const hits = await search('蓝莓松饼');
    expect(hits.map((h) => h.blockId)).toEqual([blockId]);
  });

  it('reindexes content edited via updateBlockContent', async () => {
    const blockId = await seedBlock('一段与关键词无关的原始内容');
    expect(await search('蓝莓松饼')).toHaveLength(0);

    await updateBlockContent(blockId, '蓝莓松饼的改良配方');
    const hits = await search('蓝莓松饼');
    expect(hits.map((h) => h.blockId)).toEqual([blockId]);
  });

  it('reindexes an annotation edited via updateBlockAnnotation', async () => {
    const blockId = await seedBlock('与关键词无关的正文');
    expect(await search('蓝莓松饼')).toHaveLength(0);

    await updateBlockAnnotation(blockId, '批注：往蓝莓松饼这个方向试试');
    const hits = await search('蓝莓松饼');
    expect(hits.map((h) => h.blockId)).toEqual([blockId]);
    expect(hits[0]!.field).toBe('annotation');
  });
});

// PLAN_EN.md §9.10 v2.9 / §18 rule 10: hitOffsets must carry every match across
// both fields so BlockItem can wrap each occurrence in <mark> and the
// ProjectFindBar can step through them.
describe('hitLead —— 预览卡里那一小段字', () => {
  const hitOf = (content: string, query: string): SearchHit => {
    const { field, snippet } = buildSnippet(content, null, query);
    return {
      blockId: 'b',
      threadId: 't',
      threadTitle: '',
      workspaceId: 'w',
      workspaceTitle: '',
      createdAt: 0,
      field,
      snippet,
      passage: [],
      gist: null,
      hitOffsets: [],
      missingTerms: [],
    };
  };

  it('命中词在很后面时，从命中词前一点开始切 —— ⛔ 不是从行首', () => {
    const long = '前面这一段废话很长'.repeat(6) + '这里才是关键词后面还有字';
    const lead = hitLead(hitOf(long, '关键词'), 30);
    expect(lead.match).not.toBeNull();
    // 卡片上真的看得见命中词
    expect(lead.text.slice(lead.match!.start, lead.match!.end)).toBe('关键词');
    expect(lead.text.length).toBeLessThanOrEqual(31); // 30 + 那个省略号
  });

  it('命中就在行首时不加省略号，偏移量也不挪', () => {
    const lead = hitLead(hitOf('关键词开头的一行', '关键词'), 30);
    expect(lead.text.startsWith('关键词')).toBe(true);
    expect(lead.match).toEqual({ start: 0, end: 3 });
  });

  it('逐字对不上时退回第一行有字的，⛔ 不是空行', () => {
    const hit = hitOf('\n\n有字的第一行\n第二行', '对不上的词');
    const lead = hitLead(hit, 30);
    expect(lead.text).toBe('有字的第一行');
    expect(lead.match).toBeNull();
  });
});

// P32-8：选中的那条结果展开看的那一段。
describe('buildPassage', () => {
  const marked = (p: ReturnType<typeof buildPassage>) =>
    p.map((l) => l.marks.map((m) => l.text.slice(m.start, m.end)));

  it('整段都在，几个词都标出来；别的段落不带进来', () => {
    const text = '上一段。\n\n第一句。\n第二句说到截止。\n第三句，推荐信也在。\n最后一句。\n\n下一段。';
    const p = buildPassage(text, null, '推荐信 截止');
    expect(p.map((l) => l.text)).toEqual(['第一句。\n第二句说到截止。\n第三句，推荐信也在。\n最后一句。']);
    expect(marked(p)).toEqual([['截止', '推荐信']]);
  });

  it('一段只有一行：收着时看得到的上下两行还在，里面有要找的词也标', () => {
    const text = '上一段。\n\n这一段说到截止。\n\n下一段有推荐信。\n还有一行。';
    const p = buildPassage(text, null, '截止 推荐信');
    expect(p.map((l) => [l.text, l.isHit])).toEqual([
      ['上一段。', false],
      ['这一段说到截止。', true],
      ['下一段有推荐信。', false],
    ]);
    expect(marked(p)).toEqual([[], ['截止'], ['推荐信']]);
  });

  // 展开最多 12 行：词在很后面的时候从它前面一点开始，不然展开了还是看不到它。
  it('词在一大段的很后面：从它前面几行开始，前头写省略号', () => {
    const [one] = buildPassage(`${'字'.repeat(900)}截止${'后'.repeat(9000)}`, null, '截止');
    expect(one!.text.startsWith('…字')).toBe(true);
    expect(one!.marks[0]!.start).toBeLessThan(6 * 45);
    expect(marked([one!])).toEqual([['截止']]);
    expect(one!.text.length).toBeLessThan(2000);
    const list = Array.from({ length: 100 }, (_, i) => (i === 59 ? '第 60 条：截止' : `第 ${i + 1} 条`)).join('\n');
    const [many] = buildPassage(list, null, '截止');
    expect(many!.text.startsWith('…第 ')).toBe(true);
    expect(many!.text.slice(0, many!.marks[0]!.start).split('\n').length).toBeLessThanOrEqual(7);
  });

  it('图片行写成「[图片] 说明」，⛔ 不露编号', () => {
    const p = buildPassage('看图\n![旧版 截止 的样子](spool-image:abc)', null, '截止');
    expect(p.map((l) => l.text)).toEqual(['看图\n[image] 旧版 截止 的样子']);
    expect(marked(p)).toEqual([['截止']]);
  });

  it('只有批注里有：展开的是批注那一段；逐字对不上就和收着时一样', () => {
    expect(buildPassage('正文', '先问导师\n截止是周五', '截止').map((l) => l.text)).toEqual(['先问导师\n截止是周五']);
    expect(buildPassage('一\n二', null, '没有的').map((l) => l.text)).toEqual(['一', '二']);
  });

  it('search() 带回来的结果里有它', async () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb(makeAdapter(sqlite));
    const ws = await createWorkspace('学习');
    const thread = await createThread(ws.id, '申请');
    await createBlock({ threadId: thread.id, content: '第一句。\n截止是周五。\n最后一句。' });
    const [hit] = await search('截止');
    expect(hit!.passage.map((l) => l.text)).toEqual(['第一句。\n截止是周五。\n最后一句。']);
    __setTestDb(null);
    sqlite.close();
  });
});

describe('buildHitOffsets', () => {
  it('returns a single offset for one match', () => {
    const offsets = buildHitOffsets('the keyword here', null, 'keyword');
    expect(offsets).toEqual([{ field: 'content', start: 4, end: 11 }]);
  });

  it('returns every offset in source order for multiple content matches', () => {
    // 「spools」 counts too (P32-13b): from the start of a word, the part that was typed.
    const offsets = buildHitOffsets('Spool spools the spool', null, 'spool');
    expect(offsets).toEqual([
      { field: 'content', start: 0, end: 5 },
      { field: 'content', start: 6, end: 11 },
      { field: 'content', start: 17, end: 22 },
    ]);
  });

  it('tags the field as annotation when only the annotation matches', () => {
    const offsets = buildHitOffsets('正文里没有', '批注里有关键词', '关键词');
    expect(offsets).toEqual([{ field: 'annotation', start: 4, end: 7 }]);
  });

  it('returns offsets from both fields when both match (content first)', () => {
    const offsets = buildHitOffsets('Spool one', 'note about Spool', 'spool');
    expect(offsets).toEqual([
      { field: 'content', start: 0, end: 5 },
      { field: 'annotation', start: 11, end: 16 },
    ]);
  });
});

// P1B A3: the find bar's matches for one project — the search's own rule, over the blocks in
// the order the feed draws them.
describe('hitsInBlocks', () => {
  const b = (id: string, content: string, annotation: string | null = null) => ({
    id,
    threadId: 't',
    content,
    annotation,
  });

  it('keeps the timeline order and leaves out blocks with no literal match', () => {
    const hits = hitsInBlocks([b('late', 'Spool'), b('none', 'nope'), b('early', 'x', 'spool')], 'spool');
    expect(hits.map((h) => h.blockId)).toEqual(['late', 'early']);
    expect(hits[1]!.field).toBe('annotation');
  });

  it('counts every 处 with the same offsets as buildHitOffsets, query trimmed', () => {
    const [hit] = hitsInBlocks([b('a', 'Spool spools', 'a spool')], '  spool ');
    expect(hit!.hitOffsets).toEqual(buildHitOffsets('Spool spools', 'a spool', 'spool'));
  });

  it('finds nothing for an empty query', () => {
    expect(hitsInBlocks([b('a', 'anything')], '   ')).toEqual([]);
  });
});

describe('search() hitOffsets (FTS5 path)', () => {
  let sqlite: Sqlite;

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb(makeAdapter(sqlite));
  });

  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  const seed = async (content: string, annotation: string | null = null) => {
    const ws = await createWorkspace('工作区');
    const thread = await createThread(ws.id, '脉络');
    const block = await createBlock({ threadId: thread.id, content, annotation });
    return block.id;
  };

  it('carries every match in a multi-hit block back through search()', async () => {
    const blockId = await seed('Spool spools the spool again');
    const hits = await search('spool');
    expect(hits.map((h) => h.blockId)).toEqual([blockId]);
    expect(hits[0]!.hitOffsets).toEqual([
      { field: 'content', start: 0, end: 5 },
      { field: 'content', start: 6, end: 11 },
      { field: 'content', start: 17, end: 22 },
    ]);
  });

  it('returns content + annotation offsets together when both fields match', async () => {
    const blockId = await seed('Spool capture', 'second Spool in annotation');
    const hits = await search('spool');
    expect(hits.map((h) => h.blockId)).toEqual([blockId]);
    expect(hits[0]!.hitOffsets).toEqual([
      { field: 'content', start: 0, end: 5 },
      { field: 'annotation', start: 7, end: 12 },
    ]);
  });
});

describe('search() hitOffsets (LIKE fallback, 1-2 char query)', () => {
  let sqlite: Sqlite;

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb(makeAdapter(sqlite));
  });

  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  it('returns every offset for a short query that falls back to LIKE', async () => {
    // FTS5 trigram needs ≥3 chars; 2-char Chinese forces the LIKE path.
    const ws = await createWorkspace('工作区');
    const thread = await createThread(ws.id, '脉络');
    const block = await createBlock({
      threadId: thread.id,
      content: '结论一：结论二。结论三',
      annotation: null,
    });
    const hits = await search('结论');
    expect(hits.map((h) => h.blockId)).toEqual([block.id]);
    expect(hits[0]!.hitOffsets).toEqual([
      { field: 'content', start: 0, end: 2 },
      { field: 'content', start: 4, end: 6 },
      { field: 'content', start: 8, end: 10 },
    ]);
  });
});

// P32-6：几个词分开找，和 AI 那边（mcp.rs 的 search_blocks）同一套规矩；英文词怎么算对上，13b 起两边不一样。
describe('几个词', () => {
  let sqlite: Sqlite;

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb(makeAdapter(sqlite));
  });

  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  const seedBlock = async (content: string, project = '脉络', annotation: string | null = null) => {
    const ws = await createWorkspace('学习');
    const thread = await createThread(ws.id, project);
    return createBlock({ threadId: thread.id, content, annotation });
  };
  const found = async (query: string) => (await search(query)).map((h) => [h.blockId, h.missingTerms]);

  it('空白切开，全角空格也算；同一个词只算一次；最多六个', () => {
    expect(splitTerms('推荐信\u3000截止 截止')).toEqual(['推荐信', '截止']);
    expect(splitTerms(' Plan plan  PLAN ')).toEqual(['Plan']);
    expect(splitTerms('1 2 3 4 5 6 7')).toHaveLength(6);
    expect(splitTerms(' \u3000 ')).toEqual([]);
  });

  it('英文不从词的中间对上：AI 搜不到 maintain', async () => {
    expect(buildHitOffsets('maintain the AI plan', null, 'AI')).toEqual([
      { field: 'content', start: 13, end: 15 },
    ]);
    const plan = await seedBlock('the AI plan');
    await seedBlock('we maintain it');
    const degree = await seedBlock('GRE scores');
    await seedBlock('a degree');
    expect(await found('AI')).toEqual([[plan.id, []]]);
    expect(await found('gre')).toEqual([[degree.id, []]]);
  });

  it('两个词各自标出来', () => {
    expect(buildHitOffsets('推荐信截止', null, '推荐 截止').map((o) => o.start)).toEqual([0, 3]);
  });

  it('一个词是另一个词的一部分时，叠着的地方只标一次', () => {
    expect(buildHitOffsets('推荐信和推荐', null, '推荐 推荐信')).toEqual([
      { field: 'content', start: 0, end: 3 },
      { field: 'content', start: 4, end: 6 },
    ]);
  });

  it('那一行是最先出现的那个词所在的行；正文里一个都没有才看批注', () => {
    const { field, snippet } = buildSnippet('开头\n先说截止\n再说推荐信', '推荐信', '推荐信 截止');
    expect(field).toBe('content');
    expect(snippet[1]).toEqual({ text: '先说截止', isHit: true, match: { start: 2, end: 4 } });
    expect(buildSnippet('模板', '推荐信的截止时间', '截止 推荐信').snippet[0]!.match).toEqual({ start: 0, end: 3 });
  });

  it('全库：都有的在前，只中一个的在后，写明缺哪个', async () => {
    const a = await seedBlock('推荐信要三封，截止 12 月 1 日');
    const b = await seedBlock('推荐信模板');
    const c = await seedBlock('截止时间表');
    expect(await found('推荐信 截止')).toEqual([
      [a.id, []],
      [c.id, ['推荐信']],
      [b.id, ['截止']],
    ]);
  });

  it('项目名或工作区名里有的词也算；只有名字对上的块不算', async () => {
    const a = await seedBlock('The interim deadline is Friday', 'Alpha 申请');
    await seedBlock('别的', 'Alpha 申请');
    const b = await seedBlock('Alpha is elsewhere', 'Beta');
    expect(await found('Alpha interim deadline')).toEqual([
      [a.id, []],
      [b.id, ['interim', 'deadline']],
    ]);
    expect(await found('学习 elsewhere')).toEqual([[b.id, []]]);
  });

  it('一个项目里：有全中的就只走全中的；一块都没有才走只中一部分的', () => {
    const block = (id: string, content: string, annotation: string | null = null) => ({
      id,
      threadId: 't',
      content,
      annotation,
    });
    const A = block('a', '推荐信要三封', '截止 12 月 1 日');
    const B = block('b', '推荐信模板');
    const C = block('c', '截止时间表');
    const D = block('d', '别的');
    const walk = (blocks: (typeof A)[], query: string, names?: string[]) =>
      hitsInBlocks(blocks, query, names).map((h) => [h.blockId, h.missingTerms]);
    expect(walk([A, B, C, D], '推荐信 截止')).toEqual([['a', []]]);
    expect(walk([B, C, D], '推荐信 截止')).toEqual([
      ['b', ['截止']],
      ['c', ['推荐信']],
    ]);
    // 项目名里有的词，在这个项目里每一块都算有 —— 和全库那边一样。
    expect(walk([B, C, D], '申请 截止', ['申请', '学习'])).toEqual([['c', []]]);
  });

  // P32-13b（Ocean 12-22，第 417 条）：打到一半也要有结果，所以从词的开头对上就算。三处都走一遍：
  // 全库、⌘F 在项目里找、编辑时查这一块。
  it.each([
    ['plan', 'two plans', true],
    ['plan', 'we are planning it', true],
    ['recommen', 'a recommendation letter', true],
    ['202', 'by June 2027', true],
    ['20', 'by June 2027', true],
    ['AI', 'aim higher', true], // 代价：开头一样的也出来
    ['AI', 'we maintain it', false],
    ['plan', 'an implant', false],
    ['plans', 'the plan', false],
    ['推荐', '写推荐信', true], // 中文照旧按片段
    ['荐信', '写推荐信', true],
  ])('搜「%s」，「%s」里有没有：%s', async (query, text, yes) => {
    const block = await seedBlock(text);
    expect(await found(query)).toEqual(yes ? [[block.id, []]] : []);
    expect(hitsInBlocks([{ id: 'b', threadId: 't', content: text, annotation: null }], query)).toHaveLength(yes ? 1 : 0);
    const at = nextInText(text, query, 0, 1);
    expect(at && text.slice(at.start, at.end)).toBe(yes ? query.toLowerCase() : null); // 标的是打出来的那几个字
  });

  it('全库里整个词对上的排在前面：一个词', async () => {
    const plan = await seedBlock('there is a plan somewhere in this long sentence about other things');
    const plans = await seedBlock('plans, planning, plans');
    expect((await found('plan')).map(([id]) => id)).toEqual([plan.id, plans.id]);
    // 一两个字的词走的是另一条查询。
    const ai = await seedBlock('AI notes');
    const air = await seedBlock('air ticket');
    expect((await found('AI')).map(([id]) => id)).toEqual([ai.id, air.id]);
  });

  it('全库里整个词对上的排在前面：几个词，三档不动，同一档里整词多的在前，再是新的在前', async () => {
    const some = await seedBlock('only a plan');
    const apart = await seedBlock('a plan with AI in it');
    const together = await seedBlock('the AI plan');
    const togetherLonger = await seedBlock('AI plans');
    const apartLonger = await seedBlock('planning with AI');
    const someLonger = await seedBlock('air');
    const someNewer = await seedBlock('the plan again');
    expect(await found('AI plan')).toEqual([
      [together.id, []],
      [togetherLonger.id, []],
      [apart.id, []],
      [apartLonger.id, []],
      [someNewer.id, ['AI']],
      [some.id, ['AI']],
      [someLonger.id, ['plan']],
    ]);
  });

  it('项目名里是整个词，也算整个词对上', async () => {
    const named = await seedBlock('推荐信', 'Study plan');
    const longer = await seedBlock('推荐信和 plans', '别的');
    expect((await found('plan 推荐信')).map(([id]) => id)).toEqual([named.id, longer.id]);
  });

  // `gui` = 界面上英文从词的开头对上就算（13b），和 AI 那边不一样的那几条在这里单独写。
  it('和 AI 那边同一份例子', async () => {
    for (const { query, blocks, ...both } of sharedTerms) {
      const { order, missing } = 'gui' in both && both.gui ? both.gui : both;
      sqlite.exec('DELETE FROM workspaces');
      const ids: string[] = [];
      for (const text of blocks) ids.push((await seedBlock(text)).id);
      const hits = await search(query);
      expect(hits.map((h) => ids.indexOf(h.blockId)), query).toEqual(order);
      expect(hits.map((h) => h.missingTerms), query).toEqual(missing);
    }
  });
});
