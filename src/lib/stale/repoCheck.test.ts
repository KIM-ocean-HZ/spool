import { createRequire } from 'node:module';
import type Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RepoCheckScan } from '@/lib/ai/compress';
import { bandOf } from '@/lib/blocks/band';
import { isMcpSource, sourceIcon } from '@/lib/blocks/sourceIcon';
import { createBlock, listBlocksByThread, type Block } from '@/lib/db/blocks';
import { __setTestDb } from '@/lib/db/client';
import schemaSql from '@/lib/db/schema.sql?raw';
import { createThread } from '@/lib/db/threads';
import { createWorkspace } from '@/lib/db/workspaces';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  decideRepoBlock,
  quoteInFile,
  quotesInPlace,
  repoAllDecided,
  repoKeys,
  sectionOf,
  wholeSentence,
  type RepoCheckSession,
} from './repoCheck';

// P16-4: what a click on a repo check result writes. When the new side is a file of the repository, its sentence
// becomes a block of the project first (DISCOVERED-20261025-2), then the relation; when it is another block, that
// block is used as it is. And 「对过了」 waits for every entry.

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
type Sqlite = InstanceType<typeof DatabaseSync>;
type SqlValue = string | number | bigint | null | Uint8Array;
const toNumbered = (sql: string): string => sql.replace(/\$(\d+)/g, '?$1');
const makeAdapter = (handle: Sqlite): Database =>
  ({
    execute: async (sql: string, params: unknown[] = []) => {
      const r = handle.prepare(toNumbered(sql)).run(...(params as SqlValue[]));
      return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
    },
    select: async (sql: string, params: unknown[] = []) => handle.prepare(toNumbered(sql)).all(...(params as SqlValue[])),
  }) as unknown as Database;

const scan = (over: Partial<RepoCheckScan>): RepoCheckScan => ({
  outcome: { ok: true } as RepoCheckScan['outcome'],
  blocks: [],
  followUps: [],
  summary: null,
  dropped: [],
  workspaceId: 'w',
  ...over,
});

// A state file of a repository, as Rust hands it over with the answer.
const FILE = `# Thesis

写给自己看的交接。

## 现在做到哪

RFT 不做了，改成本地 LoRA 微调。第三章写完了初稿。

## 计划

不做：
- 不训练大模型。
- 不接云端。

### 下一步

把第四章的实验补完，
再交开题。

\`\`\`bash
# 装依赖
npm ci
\`\`\`

这一段在代码块后面。

## [归档](archive/README.md)

## MCP 工具

工具一共 36 个。
`;

describe('repo check clicks', () => {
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

  it('a file of the repository becomes a block, then corrects the old one; another block is used as it is', async () => {
    const ws = await createWorkspace('Flux');
    const th = await createThread(ws.id, 'flux');
    const old = await createBlock({ threadId: th.id, content: '训练计划：用学院 GPU 跑 RFT。' });
    const later = await createBlock({ threadId: th.id, content: '改成本地 LoRA。' });
    const blocks = await listBlocksByThread(th.id);
    const said: string[] = [];
    const fromFile = {
      staleSeq: old.seq!, kind: 'corrects' as const, why: '仓库说不做 RFT 了', quoteStale: '用学院 GPU 跑 RFT',
      from: 'docs/PLAN.md', quoteNew: 'RFT 不做了', retyped: false,
    };
    expect(await decideRepoBlock(th.id, fromFile, 'merge', blocks, (m) => said.push(m))).toBe(true);
    const after = await listBlocksByThread(th.id);
    const made = after.find((b) => b.id !== old.id && b.id !== later.id)!;
    expect(made.content).toContain('RFT 不做了');
    expect(made.source).toContain('docs/PLAN.md');
    expect([made.refBlockId, made.refKind, made.correctedQuote]).toEqual([old.id, 'corrects', '用学院 GPU 跑 RFT']);
    expect(after.find((b) => b.id === old.id)!.staleAt).toBeNull();

    const fromBlock = { ...fromFile, from: `#${later.seq}`, kind: 'supersedes' as const };
    expect(await decideRepoBlock(th.id, fromBlock, 'retire', after, (m) => said.push(m))).toBe(true);
    const retired = (await listBlocksByThread(th.id)).find((b) => b.id === old.id)!;
    expect(retired.staleAt).not.toBeNull();
    expect(retired.replacedByBlockId).toBe(later.id);
    expect((await listBlocksByThread(th.id)).length).toBe(3);
    expect(said).toEqual([]);
  });

  // P16-4 验收（11-10 Ocean「来源全部都是：仓库 · 提交标题，没看懂什么意思，写的清楚一点」）.
  it('the block it makes says which folder, and which part of it', async () => {
    useSettingsStore.setState({ language: 'zh' });
    const ws = await createWorkspace('spool');
    const th = await createThread(ws.id, '新功能&新想法记录');
    const old = await createBlock({ threadId: th.id, content: 'AI 接着聊时会把整个项目再读一遍。' });
    const base = { staleSeq: old.seq!, kind: 'corrects' as const, why: '已经做了', quoteStale: '再读一遍', retyped: false };
    const made = async (from: string, folder: string | null) => {
      const before = new Set((await listBlocksByThread(th.id)).map((b) => b.id));
      const blocks = await listBlocksByThread(th.id);
      expect(await decideRepoBlock(th.id, { ...base, from, quoteNew: 'feat(p16-1): 只读新加的块' }, 'merge', blocks, () => {}, 1, folder)).toBe(true);
      return (await listBlocksByThread(th.id)).find((b) => !before.has(b.id))!;
    };
    const commit = await made('commits', 'Knote');
    expect(commit.source).toBe('Knote 仓库 · 提交记录');
    expect(commit.content).toBe('「Knote」最近的一次提交中写道：\n\nfeat(p16-1): 只读新加的块');
    const file = await made('docs/HANDOFF.md', 'Knote');
    expect(file.source).toBe('Knote 仓库 · docs/HANDOFF.md');
    expect(file.content.startsWith('「Knote」中的 docs/HANDOFF.md 现在写的是：')).toBe(true);
    const changes = await made('changes', 'Knote');
    expect(changes.content.startsWith('「Knote」自上次检查以来改动过的文件：')).toBe(true);
    // No folder name to hand (the card never loaded): still readable, never 「提交标题」.
    const bare = await made('commits', null);
    expect(bare.source).toBe('仓库 · 提交记录');
    expect(bare.content.startsWith('「关联的文件夹」最近的一次提交')).toBe(true);
    useSettingsStore.setState({ language: 'en' });
    const en = await made('commits', 'Knote');
    expect([en.source, en.content]).toEqual(['Knote repository · commit history', 'A recent commit in “Knote” says:\n\nfeat(p16-1): 只读新加的块']);
  });

  it('a block that is gone is said, not done; 「对过了」 waits for every entry', async () => {
    const said: string[] = [];
    const item = { staleSeq: 99, kind: 'corrects' as const, why: 'x', quoteStale: 'a', from: 'commits', quoteNew: 'b', retyped: false };
    expect(await decideRepoBlock('t', item, 'merge', [], (m) => said.push(m))).toBe(false);
    expect(said.length).toBe(1);
    const s = scan({ blocks: [item], summary: { text: '新摘要', why: '' } });
    expect(repoKeys(s)).toEqual(['b0', 's']);
    const sess: RepoCheckSession = { scan: s, blocks: [], decided: { b0: 'keep' }, startedAt: 0, synced: false };
    expect(repoAllDecided(sess)).toBe(false);
    expect(repoAllDecided({ ...sess, decided: { b0: 'keep', s: 'apply' } })).toBe(true);
    expect(repoAllDecided({ ...sess, scan: scan({}) , decided: {} })).toBe(true);
  });

  // P32-11 (DISCOVERED-20261117-6): one plan file's 「不做」 list was in the library three times, each copy replacing
  // a different old block, and the duplicate finder reported them all.
  describe('one sentence of the repository is kept once', () => {
    const NOW = 1_800_000_000_000;
    const say = (m: string): void => {
      throw new Error(m);
    };
    const project = async (olds: string[]) => {
      useSettingsStore.setState({ language: 'zh' });
      const th = await createThread((await createWorkspace('论文')).id, 'thesis');
      const made: Block[] = [];
      for (const content of olds) made.push(await createBlock({ threadId: th.id, content }));
      return { th, olds: made };
    };
    const quoteFor = (old: Block, quoteNew = 'RFT 不做了，改成本地 LoRA 微调。') =>
      quoteInFile(
        {
          staleSeq: old.seq!, kind: 'corrects' as const, why: '仓库说不做 RFT 了', quoteStale: old.content,
          from: 'HANDOFF.md', quoteNew, retyped: false,
        },
        [['HANDOFF.md', FILE]],
      );
    const fromRepo = async (threadId: string) =>
      (await listBlocksByThread(threadId)).filter((b) => b.source?.startsWith('thesis 仓库'));

    it('replacing two old blocks adds one, and both point at it', async () => {
      const { th, olds: [old1, old2] } = await project(['训练：用学院 GPU 跑 RFT。', '第三章：RFT 的结果。']);
      await decideRepoBlock(th.id, quoteFor(old1!), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      await decideRepoBlock(th.id, quoteFor(old2!), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      const made = await fromRepo(th.id);
      expect(made).toHaveLength(1);
      expect(made[0]!.source).toBe('thesis 仓库 · HANDOFF.md · 现在做到哪');
      const after = await listBlocksByThread(th.id);
      for (const old of [old1!, old2!]) expect(after.find((b) => b.id === old.id)!.replacedByBlockId).toBe(made[0]!.id);
    });

    it('correcting a second and a third old block says where the sentence is, not the sentence', async () => {
      const { th, olds } = await project(['训练：用学院 GPU 跑 RFT。', '第三章：RFT 的结果。', '答辩讲 RFT。']);
      const before = await listBlocksByThread(th.id); // the page keeps the list from when it ran
      for (const old of olds) await decideRepoBlock(th.id, quoteFor(old), 'merge', before, say, NOW, 'thesis');
      const made = await fromRepo(th.id);
      expect(made.map((b) => b.content)).toEqual([
        '「thesis」中的 HANDOFF.md 现在写的是：\n\nRFT 不做了，改成本地 LoRA 微调。',
        `同一句，见 #${made[0]!.seq}。`,
        `同一句，见 #${made[0]!.seq}。`,
      ]);
      expect(made.map((b) => [b.refBlockId, b.refKind, b.correctedQuote])).toEqual(olds.map((o) => [o.id, 'corrects', o.content]));
      expect(new Set(made.map((b) => b.source)).size).toBe(1);
      // The next check finds the same pair again: nothing to add.
      await decideRepoBlock(th.id, quoteFor(olds[2]!), 'merge', before, say, NOW, 'thesis');
      expect(await fromRepo(th.id)).toHaveLength(3);
    });

    it('a sentence that only replaced something can still correct one block', async () => {
      const { th, olds: [old1, old2] } = await project(['训练：用学院 GPU 跑 RFT。', '第三章：RFT 的结果。']);
      await decideRepoBlock(th.id, quoteFor(old1!), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      await decideRepoBlock(th.id, quoteFor(old2!), 'merge', await listBlocksByThread(th.id), say, NOW, 'thesis');
      const made = await fromRepo(th.id);
      expect(made.map((b) => b.refBlockId)).toEqual([old2!.id]);
    });

    it('a copy the user has retired is not brought back; another sentence is another block', async () => {
      const { th, olds: [old1, old2] } = await project(['训练：用学院 GPU 跑 RFT。', '第三章：RFT 的结果。']);
      await decideRepoBlock(th.id, quoteFor(old1!), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      sqlite.prepare('UPDATE blocks SET stale_at = 5 WHERE id = ?').run((await fromRepo(th.id))[0]!.id);
      await decideRepoBlock(th.id, quoteFor(old2!), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      expect(await fromRepo(th.id)).toHaveLength(2);
      const third = await createBlock({ threadId: th.id, content: '第三章还没动笔。' });
      await decideRepoBlock(th.id, quoteFor(third, '第三章写完了初稿。'), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      expect(await fromRepo(th.id)).toHaveLength(3);
    });

    // 「· MCP」 in a source is how the app, the SQL and mcp.rs know a block an AI wrote.
    it('a section called MCP, or Claude, does not make the user’s repository an AI', async () => {
      const { th, olds: [old] } = await project(['工具有 30 个。']);
      await decideRepoBlock(th.id, quoteFor(old!, '工具一共 36 个。'), 'retire', await listBlocksByThread(th.id), say, NOW, 'thesis');
      const [made] = await fromRepo(th.id);
      expect(made!.source).toBe('thesis 仓库 · HANDOFF.md — MCP 工具');
      expect(isMcpSource(made!.source)).toBe(false);
      for (const source of ['Knote 仓库 · CLAUDE.md · 给 Claude 的规矩', 'Knote repository · docs/a.md · In Chrome', '仓库 · 提交记录']) {
        expect(bandOf({ source, content: '一句话。' }), source).toBe('reference');
        expect(sourceIcon(source), source).toBe(sourceIcon('nothing known'));
      }
    });
  });

  describe('the quote is at least a sentence, and says where it is from', () => {
    it.each([
      ['不做：', '不做：\n- 不训练大模型。'], // it stops at a colon
      ['不做', '不做：\n- 不训练大模型。'], // …or just before one
      ['现在做到哪', '现在做到哪\nRFT 不做了，改成本地 LoRA 微调。'], // a heading
      ['## 计划', '## 计划\n不做：\n- 不训练大模型。'],
      ['下一步', '下一步\n把第四章的实验补完，\n再交开题。'], // a sentence over two lines
      ['RFT 不做了', 'RFT 不做了'], // the rest is left as it was quoted
      ['不做：\n- 不训练大模型。', '不做：\n- 不训练大模型。'],
      ['归档', '归档'], // nothing under it
      ['文件里没有的话：', '文件里没有的话：'],
    ])('%j', (quote, whole) => expect(wholeSentence(quote, FILE)).toBe(whole));

    it('a line without a full stop ends at its end; a wrapped one goes on; English full stops; at most 200 characters', () => {
      expect(wholeSentence('不做：', '不做：\n\n* 不训练大模型\n* 不接云端\n')).toBe('不做：\n* 不训练大模型');
      expect(wholeSentence('**Not doing:**', '**Not doing:**\n1. Training a model of our own, e.g. with\n   RFT. Later maybe.\n')).toBe(
        '**Not doing:**\n1. Training a model of our own, e.g. with\n   RFT.',
      );
      expect(wholeSentence('不做：', '**不做：** 训练大模型，v1.5 也不训练。别的再说。')).toBe('不做： 训练大模型，v1.5 也不训练。');
      expect(wholeSentence('规矩', '# 规矩\n**先读再写。别猜。**\n')).toBe('规矩\n**先读再写。**'); // half a bold pair is closed
      const long = wholeSentence('不做：', `不做：${'很'.repeat(400)}。`);
      expect([...long].length).toBe(200);
      expect(long.endsWith('很…')).toBe(true);
    });

    it('the heading above it; none in a code block, none above the first one, none when it is there twice', () => {
      expect(sectionOf('RFT 不做了', FILE)).toBe('现在做到哪');
      expect(sectionOf('不训练大模型。', FILE)).toBe('计划');
      expect(sectionOf('这一段在代码块后面。', FILE)).toBe('下一步');
      expect(sectionOf('## [归档](archive/README.md)', FILE)).toBe('归档');
      expect(sectionOf('写在前面。', '写在前面。\n# 标题\n')).toBeNull();
      expect(sectionOf('同一句。', '# 甲\n同一句。\n# 乙\n同一句。\n')).toBeNull();
      expect(sectionOf('不做：', '# 甲\n明确不做：x\n# 乙\n不做：\n- y\n')).toBe('乙'); // a line of its own first
      expect(sectionOf('x', `# ${'长'.repeat(50)}\nx`)).toBe(`${'长'.repeat(29)}…`);
    });

    it('a whole answer: every quote, and the files are not kept with it', () => {
      const block = { staleSeq: 3, kind: 'corrects' as const, why: '', quoteStale: 'x', from: 'PLAN.md', quoteNew: '不做：', retyped: false };
      const line = { itemId: 'f', line: 'l', standing: false, why: '', from: 'PLAN.md', quoteNew: '计划' };
      const out = quotesInPlace({ ...scan({ blocks: [block], followUps: [line] }), files: [['docs/PLAN.md', FILE]] });
      expect(out.blocks.map((b) => [b.from, b.quoteNew, b.section])).toEqual([['docs/PLAN.md', '不做：\n- 不训练大模型。', '计划']]);
      expect(out.followUps.map((f) => f.quoteNew)).toEqual(['计划\n不做：\n- 不训练大模型。']);
      expect('files' in out).toBe(false);
      expect(quotesInPlace(scan({ blocks: [block] })).blocks[0]!.quoteNew).toBe('不做：');
    });

    it('a file named without its folder gets its path; commits and other blocks are left alone', () => {
      const item = { from: 'PLAN.md', quoteNew: '不做：' };
      expect(quoteInFile(item, [['commits', '不做：'], ['docs/PLAN.md', FILE]])).toEqual({
        from: 'docs/PLAN.md', quoteNew: '不做：\n- 不训练大模型。', section: '计划',
      });
      expect(quoteInFile({ from: '#9', quoteNew: '不做：' }, [['PLAN.md', FILE]])).toEqual({ from: '#9', quoteNew: '不做：', section: null });
      expect(quoteInFile({ from: 'commits', quoteNew: 'feat:' }, [['commits', '2026-10-21 18:00 feat: 只读新加的块']])).toEqual({
        from: 'commits', quoteNew: 'feat: 只读新加的块', section: null,
      });
    });
  });
});
