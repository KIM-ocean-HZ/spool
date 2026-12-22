import { createRequire } from 'node:module';
import type Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OverlayAction } from '@/lib/capture/overlayProtocol';
import { listBlocksByThread, updateBlockContent, deleteBlock, type Block } from '@/lib/db/blocks';
import { __setTestDb } from '@/lib/db/client';
import schemaSql from '@/lib/db/schema.sql?raw';
import { createThread } from '@/lib/db/threads';
import { createWorkspace } from '@/lib/db/workspaces';
import { clear as clearUndoLog } from '@/lib/undo/undoLog';
import { useBlocksStore } from './blocksStore';
import { expectPicture, onLateShotAction, sameShotAgain } from './lateShots';
import { useSettingsStore } from './settingsStore';
import { useUndoStore } from './undoStore';

// P32 任务 10 — 截完图马上双击：卡片先出来，图后到。What the library holds at the end of each way it can go.
// The picture itself is Rust's (images.rs, tested there): here adding one puts a row of any bytes in.

const said = vi.hoisted(() => [] as { cmd: string; payload: Record<string, unknown> }[]);
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: { payload?: Record<string, unknown> }) => {
    if (args?.payload) said.push({ cmd, payload: args.payload });
    return null;
  },
}));

const rust = vi.hoisted(() => ({
  fail: '' as string,
  /** Storing takes as long as the test says. */
  gate: Promise.resolve() as Promise<void>,
  size: [1240, 800] as [number, number],
  put: (_blockId: string, _path: string): string => '',
}));
vi.mock('@/lib/images/blockImageIo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/images/blockImageIo')>()),
  imageThumb: async () => 'data:thumb',
  addImagesFromPaths: async (blockId: string, paths: string[]) => {
    await rust.gate;
    if (rust.fail) return { added: [], errors: [rust.fail] };
    const id = rust.put(blockId, paths[0]!);
    return {
      added: [{ id, blockId, position: 0, format: 'png', width: rust.size[0], height: rust.size[1], sizeBytes: 1, createdAt: 1 }],
      errors: [],
    };
  },
}));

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

/** Everything queued so far has run. */
const settled = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

describe('截图后双击，卡片先出来，图后到', () => {
  let sqlite: Sqlite;
  let here = '';
  let there = '';
  let atMs = 0;

  beforeEach(async () => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb(makeAdapter(sqlite));
    clearUndoLog();
    useSettingsStore.setState({ language: 'zh' });
    useUndoStore.setState({ entries: [], redoable: null });
    useBlocksStore.setState({ byThread: {}, attachmentsByThread: {}, imagesByBlock: {}, selectedBlockIds: new Set() });
    said.length = 0;
    rust.fail = '';
    rust.gate = Promise.resolve();
    rust.size = [1240, 800];
    rust.put = (blockId, path) => {
      sqlite
        .prepare(
          `INSERT INTO block_images (id, block_id, position, bytes, format, width, height, size_bytes, created_at)
           VALUES (?, ?, 0, x'00', 'png', 1240, 800, 1, 1)`,
        )
        .run(path, blockId);
      return path;
    };
    const ws = await createWorkspace('W');
    here = (await createThread(ws.id, '捕捉项目')).id;
    there = (await createThread(ws.id, '另一个')).id;
    atMs += 60_000;
  });
  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  /** One screenshot whose card is up: `lands(path)` = the file is there, null = a minute went by. */
  const shot = (at = atMs, source: string | null = 'Chrome · 讲义'): { lands: (path: string | null) => Promise<void> } => {
    let land: (path: string | null) => void = () => {};
    expectPicture({
      atMs: at,
      threadId: here,
      cardUp: true,
      source: Promise.resolve(source),
      picture: new Promise((r) => (land = r)),
    });
    return {
      lands: async (path) => {
        land(path);
        await settled();
      },
    };
  };
  const card = async (
    event: 'changed' | 'closed' | 'discarded',
    more: Partial<Extract<OverlayAction, { kind: 'late-shot' }>> = {},
  ): Promise<void> => {
    onLateShotAction({ kind: 'late-shot', event, atMs, threadId: here, pinned: false, note: '', ...more });
    await settled();
  };
  const inLibrary = async (threadId = here): Promise<Pick<Block, 'content' | 'annotation' | 'source' | 'pinned'>[]> =>
    (await listBlocksByThread(threadId)).map(({ content, annotation, source, pinned }) => ({ content, annotation, source, pinned }));
  const onScreen = (threadId = here): string[] => (useBlocksStore.getState().byThread[threadId] ?? []).map((b) => b.content);
  const toCard = (): Record<string, unknown>[] => said.filter((s) => s.cmd === 'update_overlay_shot').map((s) => s.payload);
  const notices = (): unknown[] => said.filter((s) => s.cmd === 'show_capture_notice').map((s) => s.payload);

  it('图到的时候卡片还在：存成一块图片，补进卡片里，⌘Z 能撤', async () => {
    await shot().lands('i1');
    expect(await inLibrary()).toEqual([{ content: '![](spool-image:i1)', annotation: null, source: 'Chrome · 讲义', pinned: false }]);
    expect(onScreen()).toEqual(['![](spool-image:i1)']);
    const [block] = await listBlocksByThread(here);
    expect(toCard()).toEqual([
      {
        atMs,
        stored: {
          blockId: block!.id,
          preview: '一张图片（1240×800）',
          fullContent: '![](spool-image:i1)',
          source: 'Chrome · 讲义',
          image: { thumb: 'data:thumb', count: 1, captionFor: 'i1' },
        },
      },
    ]);
    expect(useUndoStore.getState().entries.map((e) => e.kind)).toEqual(['capture']);
    expect(notices()).toEqual([]);
  });

  it('一整屏的截图：卡片上宽和高都写全，中英文都是', async () => {
    rust.size = [2880, 1800];
    await shot().lands('i1');
    useSettingsStore.setState({ language: 'en' });
    await shot(atMs + 6_000).lands('i2');
    expect(toCard().map((c) => (c.stored as { preview: string }).preview)).toEqual([
      '一张图片（2880×1800）',
      'An image (2880×1800)',
    ]);
  });

  it('先按 Enter 存了字：字先在库里，图到了补到同一块，字成了它的批注', async () => {
    const s = shot();
    await card('closed', { note: ' 这页讲的是边界条件 ' });
    // 图还没到，字已经是一块了 —— 这时候退出 Spool，字也在。
    expect(await inLibrary()).toEqual([{ content: '这页讲的是边界条件', annotation: null, source: null, pinned: false }]);
    await s.lands('i1');
    const after = { content: '![](spool-image:i1)', annotation: '这页讲的是边界条件', source: 'Chrome · 讲义', pinned: false };
    expect(await inLibrary()).toEqual([after]);
    expect(useBlocksStore.getState().byThread[here]).toMatchObject([after]);
    expect(useBlocksStore.getState().imagesByBlock[(await listBlocksByThread(here))[0]!.id]).toHaveLength(1);
    expect(useUndoStore.getState().entries).toHaveLength(1);
    expect(toCard()).toEqual([]);
  });

  it('⭐ 第一张还在等，又截了第二张：各归各的块', async () => {
    const [first, second] = [atMs, atMs + 6_000];
    const a = shot(first);
    await card('closed', { atMs: first, note: '第一张' });
    const b = shot(second);
    await card('closed', { atMs: second, note: '第二张' });
    await b.lands('i2');
    await a.lands('i1');
    expect((await inLibrary()).map((x) => [x.annotation, x.content])).toEqual([
      ['第一张', '![](spool-image:i1)'],
      ['第二张', '![](spool-image:i2)'],
    ]);
  });

  it('一分钟没来：字留着；卡片还在就写在卡片上，不在就说一声', async () => {
    const s = shot();
    await card('closed', { note: '只有字' });
    await s.lands(null);
    expect(await inLibrary()).toEqual([{ content: '只有字', annotation: null, source: null, pinned: false }]);
    expect(notices()).toEqual([{ kind: 'late-shot', msg: '这张图没等到' }]);

    atMs += 1;
    await shot().lands(null);
    expect(toCard()).toEqual([{ atMs, problem: '这张图没等到' }]);
    // 卡片上写着「没等到」之后，写了字按 Enter：字照样存下。
    await card('closed', { note: '后来写的' });
    expect((await inLibrary()).map((x) => x.content)).toEqual(['只有字', '后来写的']);
  });

  it('没写字就关了：图到了照样存；一分钟没来就什么都不留', async () => {
    const s = shot();
    await card('closed');
    expect(await inLibrary()).toEqual([]);
    await s.lands('i1');
    expect((await inLibrary()).map((x) => x.content)).toEqual(['![](spool-image:i1)']);
    expect(toCard()).toEqual([]);

    atMs += 1;
    const t = shot();
    await card('closed');
    await t.lands(null);
    expect(await inLibrary()).toHaveLength(1);
  });

  it('按了撤销：什么都不留，图后来到了也不补；图刚存进去才按的，撤回来', async () => {
    const s = shot();
    await card('discarded');
    await s.lands('i1');
    expect(await inLibrary()).toEqual([]);
    expect([...toCard(), ...notices()]).toEqual([]);

    atMs += 1;
    let stored: () => void = () => {};
    rust.gate = new Promise((r) => (stored = r));
    const t = shot();
    await t.lands('i2');
    await card('discarded'); // 图正在往里存
    stored();
    await settled();
    expect(await inLibrary()).toEqual([]);
    expect(onScreen()).toEqual([]);
    expect(useUndoStore.getState().entries.filter((e) => !e.invalidated)).toEqual([]);
  });

  it('等图的时候改了项目、置了顶：图存到改过的地方', async () => {
    const s = shot();
    await card('changed', { threadId: there, pinned: true });
    await s.lands('i1');
    expect(await inLibrary()).toEqual([]);
    expect(await inLibrary(there)).toMatchObject([{ content: '![](spool-image:i1)', pinned: true }]);
  });

  it('图正在往里存的那半秒里改了项目、写完字关掉：跟过去，字成批注，只有一块', async () => {
    await createThreadBlock(there, '原来就有的一块');
    let stored: () => void = () => {};
    rust.gate = new Promise((r) => (stored = r));
    const s = shot();
    await s.lands('i1');
    await card('changed', { threadId: there });
    await card('closed', { threadId: there, pinned: true, note: '写完了' });
    stored();
    await settled();
    expect(await inLibrary()).toEqual([]);
    expect(onScreen()).toEqual([]);
    const [, moved] = await listBlocksByThread(there);
    expect(moved).toMatchObject({ content: '![](spool-image:i1)', annotation: '写完了', pinned: true, seq: 2 });
    expect(onScreen(there)).toEqual(['原来就有的一块', '![](spool-image:i1)']);
    const live = useUndoStore.getState().entries.filter((e) => !e.invalidated);
    expect(live.map((e) => (e.payload as { threadId?: string }).threadId)).toEqual([there]);
  });

  it('存下的字在图到之前改过：图接在后面；整块删掉了：不再补，也不打扰', async () => {
    const s = shot();
    await card('closed', { note: '草稿' });
    const [block] = await listBlocksByThread(here);
    await updateBlockContent(block!.id, '改过的一句');
    await s.lands('i1');
    expect(await inLibrary()).toMatchObject([{ content: '改过的一句\n![](spool-image:i1)', annotation: null }]);

    atMs += 1;
    const t = shot();
    await card('closed', { note: '不要了' });
    const gone = (await listBlocksByThread(here)).find((b) => b.content === '不要了')!;
    await deleteBlock(gone.id);
    await t.lands('i2');
    expect(await inLibrary()).toHaveLength(1);
    expect(notices()).toEqual([]);
  });

  it('等着的时候对同一张截图又双击：卡片在就不动；字存过了说一声；关掉了就重新出卡，图只存一份', async () => {
    expect(sameShotAgain(atMs)).toBe(false); // 头一次
    const s = shot();
    expect(sameShotAgain(atMs)).toBe(true);
    expect(notices()).toEqual([]);
    await card('closed');
    expect(sameShotAgain(atMs)).toBe(false);
    const again = shot();
    await s.lands('i1');
    expect(await inLibrary()).toEqual([]);
    await card('closed', { note: '第二次写了字' });
    expect(sameShotAgain(atMs)).toBe(true);
    expect(notices()).toEqual([{ kind: 'late-shot', msg: '图还在存，到了自动补上' }]);
    await again.lands('i1');
    expect(await inLibrary()).toMatchObject([{ content: '![](spool-image:i1)', annotation: '第二次写了字' }]);
    expect(sameShotAgain(atMs)).toBe(false); // 到了之后再双击，照旧再捕一次
  });

  it('图放不进去：说清为什么，不留空块，写的字还在', async () => {
    rust.fail = 'too_large:41943040';
    const s = shot();
    await s.lands('i1');
    expect(await inLibrary()).toEqual([]);
    expect(toCard()).toEqual([{ atMs, problem: expect.stringContaining('太大') }]);
    await card('closed', { note: '字还在' });
    expect((await inLibrary()).map((x) => x.content)).toEqual(['字还在']);

    atMs += 1;
    const t = shot();
    await card('closed', { note: '第二句' });
    await t.lands('i2');
    expect((await inLibrary()).map((x) => x.content)).toEqual(['字还在', '第二句']);
    expect(notices()).toEqual([{ kind: 'late-shot', msg: expect.stringContaining('太大') }]);
  });

  it('桌面不让读：写清去哪儿打开', async () => {
    expectPicture({
      atMs,
      threadId: here,
      cardUp: true,
      source: Promise.resolve(null),
      picture: Promise.reject(new Error('denied')),
    });
    await settled();
    expect(toCard()).toEqual([{ atMs, problem: expect.stringContaining('桌面文件夹') }]);
  });

  const createThreadBlock = async (threadId: string, content: string): Promise<void> => {
    await useBlocksStore.getState().append({ threadId, content });
    clearUndoLog();
    useUndoStore.setState({ entries: [], redoable: null });
  };
});
