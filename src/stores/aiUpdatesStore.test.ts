import { createRequire } from 'node:module';
import type Database from '@tauri-apps/plugin-sql';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AiSeen, __setAiSeenPersistForTest } from '@/lib/db/aiSeen';
import { createBlock, deleteBlock } from '@/lib/db/blocks';
import { __setTestDb } from '@/lib/db/client';
import schemaSql from '@/lib/db/schema.sql?raw';
import { createThread } from '@/lib/db/threads';
import { createWorkspace } from '@/lib/db/workspaces';
import { clear as clearUndoLog } from '@/lib/undo/undoLog';
import { useAiUpdatesStore } from './aiUpdatesStore';
import { useBlocksStore } from './blocksStore';
import { useUndoStore } from './undoStore';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
type SqlValue = string | number | bigint | null | Uint8Array;
const toNumbered = (sql: string): string => sql.replace(/\$(\d+)/g, '?$1');

// P9S-4 — the green dot: an AI-written block the user has not had on screen.
describe('aiUpdatesStore', () => {
  let sqlite: InstanceType<typeof DatabaseSync>;
  let file: unknown;
  /** What asking the library for the newest AI writes waits on. */
  let asked: Promise<void>;
  const setCreatedAt = (id: string, at: number) =>
    sqlite.prepare('UPDATE blocks SET created_at = ? WHERE id = ?').run(at, id);

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(schemaSql);
    __setTestDb({
      execute: async (sql: string, params: unknown[] = []) => {
        const r = sqlite.prepare(toNumbered(sql)).run(...(params as SqlValue[]));
        return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
      },
      select: async (sql: string, params: unknown[] = []) => {
        const rows = sqlite.prepare(toNumbered(sql)).all(...(params as SqlValue[]));
        if (sql.includes('MAX(created_at) AS at')) await asked;
        return rows;
      },
    } as unknown as Database);
    file = undefined;
    asked = Promise.resolve();
    clearUndoLog();
    useUndoStore.setState({ entries: [], redoable: null });
    useBlocksStore.setState({ byThread: {}, attachmentsByThread: {}, imagesByBlock: {}, selectedBlockIds: new Set() });
    __setAiSeenPersistForTest({
      read: async () => file,
      write: async (s: AiSeen) => {
        file = s;
      },
    });
    useAiUpdatesStore.setState({ state: null, latest: {}, unread: new Set() });
  });

  afterEach(() => {
    __setTestDb(null);
    sqlite.close();
  });

  it('first run: everything already in the library counts as seen — nothing lights on upgrade', async () => {
    const ws = await createWorkspace('W');
    const a = await createThread(ws.id, 'A');
    const old = await createBlock({ threadId: a.id, content: 'x', source: 'Claude · MCP' });
    setCreatedAt(old.id, 1);
    await useAiUpdatesStore.getState().refresh();
    expect(useAiUpdatesStore.getState().unread.size).toBe(0);
    expect((file as AiSeen).baseline).toBeGreaterThan(1);
  });

  it('only an AI write lights a project; the user’s own capture does not', async () => {
    file = { baseline: 100, seen: {} } satisfies AiSeen;
    const ws = await createWorkspace('W');
    const mine = await createThread(ws.id, 'mine');
    const ai = await createThread(ws.id, 'ai');
    setCreatedAt((await createBlock({ threadId: mine.id, content: 'x', source: 'Google Chrome' })).id, 200);
    setCreatedAt((await createBlock({ threadId: mine.id, content: 'typed' })).id, 210);
    setCreatedAt((await createBlock({ threadId: ai.id, content: 'y', source: 'Codex · MCP' })).id, 300);
    await useAiUpdatesStore.getState().refresh();
    expect([...useAiUpdatesStore.getState().unread]).toEqual([ai.id]);
  });

  it('seeing the newest one clears it, persists, and a later AI write lights it again', async () => {
    file = { baseline: 100, seen: {} } satisfies AiSeen;
    const ws = await createWorkspace('W');
    const ai = await createThread(ws.id, 'ai');
    setCreatedAt((await createBlock({ threadId: ai.id, content: 'y', source: 'MCP' })).id, 300);
    await useAiUpdatesStore.getState().refresh();

    await useAiUpdatesStore.getState().markSeen(ai.id, 250); // an older one: still lit
    expect(useAiUpdatesStore.getState().unread.has(ai.id)).toBe(true);
    await useAiUpdatesStore.getState().markSeen(ai.id, 300);
    expect(useAiUpdatesStore.getState().unread.has(ai.id)).toBe(false);
    expect((file as AiSeen).seen[ai.id]).toBe(300);

    setCreatedAt((await createBlock({ threadId: ai.id, content: 'z', source: 'MCP' })).id, 400);
    await useAiUpdatesStore.getState().refresh();
    expect(useAiUpdatesStore.getState().unread.has(ai.id)).toBe(true);
  });

  // P32 任务 14b — a block an AI wrote long ago, carried to another project by the user's own hand, is no news there.
  describe('自己搬过去的旧块', () => {
    let from = '';
    let to = '';
    let old: string[] = [];
    const lit = async (id: string): Promise<boolean> => {
      await useAiUpdatesStore.getState().refresh(); // what the 3-second look at the library does
      return useAiUpdatesStore.getState().unread.has(id);
    };
    const move = (pairs: { originalId: string; copyId: string }[]) =>
      useBlocksStore.getState().moveForwarded({ fromThreadId: from, toThreadId: to, pairs, deleteIds: [] });

    beforeEach(async () => {
      file = { baseline: 100, seen: {} } satisfies AiSeen;
      const ws = await createWorkspace('W');
      from = (await createThread(ws.id, '原来的')).id;
      to = (await createThread(ws.id, '搬去的')).id;
      old = [];
      for (const content of ['甲', '乙']) {
        const b = await createBlock({ threadId: from, content, source: 'Codex · MCP' });
        setCreatedAt(b.id, 50 + old.length);
        old.push(b.id);
      }
      await useBlocksStore.getState().load(from);
      expect(await lit(from)).toBe(false);
    });

    it('复制、转移、撤销、重做：目标项目都不亮', async () => {
      const pairs = await useBlocksStore.getState().forwardToThread(old, to);
      expect(await lit(to)).toBe(false);
      await move(pairs);
      expect(await lit(to)).toBe(false);
      await useUndoStore.getState().undo();
      expect([await lit(from), await lit(to)]).toEqual([false, false]);
      await useUndoStore.getState().redo();
      expect(await lit(to)).toBe(false);
    });

    it('复制品先被删掉了，再说转移：也不亮', async () => {
      const [pair] = await useBlocksStore.getState().forwardToThread([old[0]!], to);
      await deleteBlock(pair!.copyId);
      await new Promise((r) => setTimeout(r, 5)); // the original takes the time it is moved at
      await move([pair!]);
      expect(await lit(to)).toBe(false);
    });

    it('目标项目里本来就有没看过的：照旧亮着', async () => {
      setCreatedAt((await createBlock({ threadId: to, content: '还没看', source: 'MCP' })).id, 300);
      const pairs = await useBlocksStore.getState().forwardToThread(old, to);
      expect(await lit(to)).toBe(true);
      await move(pairs);
      expect(await lit(to)).toBe(true);
    });

    it('搬完之后 AI 又写了一块：亮', async () => {
      await useBlocksStore.getState().forwardToThread(old, to);
      setCreatedAt((await createBlock({ threadId: to, content: '新写的', source: 'MCP' })).id, Date.now() + 1000);
      expect(await lit(to)).toBe(true);
    });
  });

  it('看过的那一刻正好在重读：不会又亮回来', async () => {
    file = { baseline: 100, seen: {} } satisfies AiSeen;
    const ai = await createThread((await createWorkspace('W')).id, 'ai');
    setCreatedAt((await createBlock({ threadId: ai.id, content: 'y', source: 'MCP' })).id, 300);
    await useAiUpdatesStore.getState().refresh();
    let answer = (): void => {};
    asked = new Promise((r) => (answer = r));
    const reread = useAiUpdatesStore.getState().refresh();
    await useAiUpdatesStore.getState().markSeen(ai.id, 300);
    answer();
    await reread;
    expect(useAiUpdatesStore.getState().unread.has(ai.id)).toBe(false);
  });

  it('an unreadable file never breaks the reload it rides on', async () => {
    __setAiSeenPersistForTest({
      read: async () => {
        throw new Error('no store');
      },
      write: async () => {},
    });
    await expect(useAiUpdatesStore.getState().refresh()).resolves.toBeUndefined();
    expect(useAiUpdatesStore.getState().unread.size).toBe(0);
  });
});
