import { getCurrentWindow } from '@tauri-apps/api/window';
import Database from '@tauri-apps/plugin-sql';
import { nanoid } from 'nanoid';
import { followUpFingerprint } from '@/lib/engine/followUp';
import { IS_MAC, localizeKeyCaps } from '@/lib/platform';
import { insertDemoProject, retranslateDemoProject } from './demoSeed';
import schemaSql from './schema.sql?raw';

export const INBOX_WORKSPACE_TITLE = '默认工作区';
export const UNSORTED_THREAD_TITLE = '未分类';

// Seeded rows are per-language (2026-07-31, HANDOFF §2.2). Unlike UI strings — Chinese
// literal as the key, translated at render (lib/i18n) — these land in the database as
// ordinary user data: editable and deletable. So a fresh install is seeded once, in the
// language the user starts in.
//
// 2026-08-03 (Ocean): a later language switch DOES re-translate the tutorial threads —
// see retranslateTutorial below — but only the rows still character-for-character as
// seeded. Anything the user touched, renamed or deleted stays exactly as they left it.
export type SeedLanguage = 'zh' | 'en';

const INBOX_TITLE: Record<SeedLanguage, string> = {
  zh: INBOX_WORKSPACE_TITLE,
  en: 'Default workspace',
};
const UNSORTED_TITLE: Record<SeedLanguage, string> = { zh: UNSORTED_THREAD_TITLE, en: 'Unsorted' };

// Set by App.tsx from the resolved UI language BEFORE anything opens the database (it
// awaits the settings load first) — the seed paths below are the only readers. Kept as
// module state rather than an import of settingsStore: db/client.ts is imported by the
// node-based Vitest suites, and the store pulls in Tauri's event IPC at module scope.
let seedLanguage: SeedLanguage = 'zh';
export const setSeedLanguage = (lang: SeedLanguage): void => {
  seedLanguage = lang;
};

// Bump this whenever schema.sql changes, and add a named step to MIGRATIONS that
// carries a database from the previous version to the new one. On startup the
// database's PRAGMA user_version is compared against this and every applicable step
// runs in sequence, each stamping user_version as its own checkpoint (§19.3).
const SCHEMA_VERSION = 39;

// Things a migration did to the user's data that the user is entitled to hear about.
// v15 is the first migration that removes anything (the retired `url` attachments), and
// DESIGN_PROJECT_FILES §5.1 ③ point 2 is explicit that it must not happen silently. The
// migration pushes here; the UI drains it once, after the database is up.
export interface MigrationNotice {
  kind: 'url-attachments-removed';
  count: number;
}
const pendingMigrationNotices: MigrationNotice[] = [];
export const drainMigrationNotices = (): MigrationNotice[] =>
  pendingMigrationNotices.splice(0, pendingMigrationNotices.length);

// Tables in reverse dependency order: the two FTS shadows (virtual, mirroring blocks
// and attachments), the v10 review queue, then attachments → blocks → threads →
// workspaces. Indexes and the blocks_* / attachments_* FTS triggers are dropped
// automatically with their owning table.
const TABLES_TO_DROP = [
  'blocks_fts',
  'attachments_fts',
  'proposals',
  'proposal_batches',
  'attachments',
  'blocks',
  'threads',
  'workspaces',
];

let dbPromise: Promise<Database> | null = null;

// Test-only seam (PLAN_EN.md §19.5). When set, getDb() yields this instead of
// opening sqlite:spool.db — letting the node:sqlite-backed Vitest cases drive the
// real query/CRUD modules against schema.sql's FTS triggers without the Tauri
// runtime. Never set outside tests.
let testDb: Database | null = null;
export const __setTestDb = (db: Database | null): void => {
  testDb = db;
};

const splitStatements = (sql: string): string[] => {
  // Strip line comments first, then split top-level statements by `;` followed by a blank
  // line. Trigger bodies (BEGIN ... END;) survive intact because the inner `;` is
  // followed by a single newline, not a blank one.
  const cleaned = sql.replace(/--.*$/gm, '').trim();
  const padded = cleaned + '\n\n';
  return padded
    .split(/;\s*\n\s*\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => (s.endsWith(';') ? s : s + ';'));
};

const applySchema = async (db: Database): Promise<void> => {
  const stmts = splitStatements(schemaSql);
  for (let i = 0; i < stmts.length; i++) {
    const stmt = stmts[i]!;
    try {
      await db.execute(stmt);
    } catch (e) {
      console.error(`[db] schema statement ${i} failed:\n${stmt}\n`, e);
      throw e;
    }
  }
};

// Schema migration. If the on-disk user_version matches SCHEMA_VERSION there is
// nothing to do. The v2 → v3 step (the v2.6 design rollback) drops two `threads`
// columns; v3 → v4 (v2.7 attachment extraction) adds three `attachments` columns;
// v4 → v5 (v2.8 §20.2) adds `attachments.include_in_pack`. All three are additive
// ALTER TABLE migrations that leave every row of user data intact. Any other
// mismatch — including a brand-new database at user_version 0 — falls back to
// dropping every table and rebuilding from schema.sql.
// Best-effort consistent snapshot taken before any schema change. VACUUM INTO copies the
// live database through the SQL engine (correct even with an open WAL) and needs no fs
// permission. A failure here must never block startup, so everything is swallowed.
// `prefix` exists so the import path (DESIGN_LIBRARY_TRANSFER §2.2) can migrate a STAGED
// copy of someone else's library through this same chain without dropping a file named
// like a snapshot of the live one — restoring the wrong file is exactly the mistake a
// misleading name causes.
const backupDbBeforeMigration = async (
  db: Database,
  fromVersion: number,
  prefix = 'spool',
): Promise<void> => {
  try {
    const { appConfigDir, join } = await import('@tauri-apps/api/path');
    const dir = await appConfigDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = await join(dir, `${prefix}.pre-migration-v${fromVersion}-${stamp}.db`);
    await db.execute(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    console.info(`[db] pre-migration backup written: ${dest}`);
  } catch (e) {
    console.error('[db] pre-migration backup FAILED (continuing without one):', e);
  }
};

// How many real user rows exist right now. Each table is counted independently so a
// brand-new database (where a table may not exist yet) reports zero instead of throwing.
const countExistingUserRows = async (db: Database): Promise<number> => {
  let total = 0;
  for (const t of ['blocks', 'attachments', 'threads', 'workspaces']) {
    try {
      const r = await db.select<{ c: number }[]>(`SELECT COUNT(*) AS c FROM ${t}`);
      total += r[0]?.c ?? 0;
    } catch {
      // Table absent on a fresh database — counts as zero, not an error.
    }
  }
  return total;
};

// Named migration registry (§19.3). Each step carries a database exactly one version
// forward and is individually idempotent (guarded ALTERs), so a crash between steps
// resumes cleanly on next startup from the checkpointed user_version. Steps run in
// sequence — a v2 database walks 2→3→4→5 in one startup pass. (The previous if-chain
// stamped a v2 database straight to 5 after only the v2→3 ALTERs, silently skipping
// the v3→4/v4→5 attachment columns; the sequential walk fixes that.)
interface Migration {
  from: number;
  to: number;
  name: string;
  run: (db: Database) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    // v2.6 design rollback (PLAN_EN.md §8.1): manual progress / next_step removed.
    // Each DROP COLUMN guarded — the column may already be absent.
    from: 2,
    to: 3,
    name: 'drop-thread-progress-and-next-step',
    run: async (db) => {
      for (const col of ['progress', 'next_step']) {
        try {
          await db.execute(`ALTER TABLE threads DROP COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] ${col}: not dropped (likely absent)`, e);
        }
      }
    },
  },
  {
    // v2.7 attachment text extraction (PLAN_EN.md §8.1). ADD COLUMN guarded — the
    // column may already exist on a database that saw a partial earlier pass.
    from: 3,
    to: 4,
    name: 'add-attachment-extraction-columns',
    run: async (db) => {
      for (const col of ['extracted_text TEXT', 'extracted_at INTEGER', 'extraction_kind TEXT']) {
        try {
          await db.execute(`ALTER TABLE attachments ADD COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] ${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v2.8 §20.2 extraction/inline split. Default 0 — existing extracted rows stop
    // auto-inlining into pack/summaries until the user opts each one in (intentional).
    from: 4,
    to: 5,
    name: 'add-attachment-include-in-pack',
    run: async (db) => {
      try {
        await db.execute(
          'ALTER TABLE attachments ADD COLUMN include_in_pack INTEGER NOT NULL DEFAULT 0',
        );
      } catch (e) {
        console.info('[db] include_in_pack: not added (likely exists)', e);
      }
    },
  },
  {
    // MCP-first pivot (2026-07-09): summary provenance. NULL on legacy rows — treated
    // like 'user' by the MCP guard, so an existing summary is protected until the user
    // clears it or an MCP write claims a fresh one.
    from: 5,
    to: 6,
    name: 'add-thread-summary-source',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE threads ADD COLUMN summary_source TEXT');
      } catch (e) {
        console.info('[db] summary_source: not added (likely exists)', e);
      }
    },
  },
  {
    // §20.13 v2.4 (D2): block-level citations — add_block.ref_block_id lets an MCP
    // writer declare which existing block a finding builds on. NULL everywhere until a
    // writer sets it; nothing in the GUI writes it yet.
    from: 6,
    to: 7,
    name: 'add-block-ref-block-id',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE blocks ADD COLUMN ref_block_id TEXT');
      } catch (e) {
        console.info('[db] ref_block_id: not added (likely exists)', e);
      }
    },
  },
  {
    // R3 BUG-2: rows written before the v2.3 client-label map stored the raw agent
    // slug ("local-agent-mode-spool · MCP"); the GUI mapped it at render time but the
    // AI-facing surfaces (pack/digest/JSON) leaked it verbatim. Normalize the stored
    // label once — provenance semantics unchanged (same client, same · MCP marker,
    // any " — detail" suffix preserved). Idempotent: the WHERE matches nothing after
    // the first run.
    from: 7,
    to: 8,
    name: 'normalize-legacy-mcp-source-labels',
    run: async (db) => {
      await db.execute(
        "UPDATE blocks SET source = 'Claude' || substr(source, instr(source, ' · MCP')) " +
          "WHERE source LIKE 'local-agent-mode%' AND instr(source, ' · MCP') > 0",
      );
    },
  },
  {
    // v9 (DESIGN_SCHEMA_V9, Ocean approved 2026-08-04) — two changes that both touch the
    // database, deliberately landed as one migration so a library is never half-way
    // between them. H-1: `blocks.seq`, the number a human can see and say ("#12"). H-3:
    // an FTS index over attachment extracted text, so the words inside an attached PDF
    // are findable. Every step is guarded, so a crash mid-step resumes cleanly.
    from: 8,
    to: 9,
    name: 'add-block-seq-and-attachment-fts',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE blocks ADD COLUMN seq INTEGER');
      } catch (e) {
        console.info('[db] blocks.seq: not added (likely exists)', e);
      }
      // Backfill in the pack's own render order (created_at, then rowid as the
      // tie-break), so "the 3rd block in the pack" and "#3" agree on a library that
      // existed before numbering did. ROW_NUMBER is computed over ALL rows, so a
      // resumed run re-derives the same numbers for whatever is still NULL.
      await db.execute(
        `WITH numbered AS (
           SELECT rowid AS rid,
                  ROW_NUMBER() OVER (PARTITION BY thread_id ORDER BY created_at ASC, rowid ASC) AS n
             FROM blocks
         )
         UPDATE blocks SET seq = (SELECT n FROM numbered WHERE numbered.rid = blocks.rowid)
          WHERE seq IS NULL`,
      );
      await db.execute(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_blocks_thread_seq ON blocks(thread_id, seq)',
      );
      await db.execute(
        `CREATE VIRTUAL TABLE IF NOT EXISTS attachments_fts USING fts5(
           extracted_text, content=attachments, content_rowid=rowid,
           tokenize = 'trigram'
         )`,
      );
      await db.execute(
        `CREATE TRIGGER IF NOT EXISTS attachments_ai AFTER INSERT ON attachments BEGIN
           INSERT INTO attachments_fts(rowid, extracted_text) VALUES (new.rowid, new.extracted_text);
         END`,
      );
      await db.execute(
        `CREATE TRIGGER IF NOT EXISTS attachments_ad AFTER DELETE ON attachments BEGIN
           INSERT INTO attachments_fts(attachments_fts, rowid, extracted_text) VALUES('delete', old.rowid, old.extracted_text);
         END`,
      );
      await db.execute(
        `CREATE TRIGGER IF NOT EXISTS attachments_au AFTER UPDATE ON attachments BEGIN
           INSERT INTO attachments_fts(attachments_fts, rowid, extracted_text) VALUES('delete', old.rowid, old.extracted_text);
           INSERT INTO attachments_fts(rowid, extracted_text) VALUES (new.rowid, new.extracted_text);
         END`,
      );
      // Index the attachments that already exist. 'rebuild' discards and re-derives the
      // whole index from the content table, so it is safe to run twice.
      await db.execute("INSERT INTO attachments_fts(attachments_fts) VALUES('rebuild')");
    },
  },
  {
    // v10 (DESIGN_MCP_WRITE_ROLE §4 M1): the triage review queue. Two brand-new tables
    // and nothing else — no column of an existing table moves, so an interrupted run
    // leaves every block, thread and workspace exactly as it was. CREATE ... IF NOT
    // EXISTS makes each step its own guard.
    from: 9,
    to: 10,
    name: 'add-proposal-queue',
    run: async (db) => {
      await db.execute(
        `CREATE TABLE IF NOT EXISTS proposal_batches (
           id               TEXT PRIMARY KEY,
           client           TEXT NOT NULL DEFAULT '',
           note             TEXT,
           source_text      TEXT,
           source_thread_id TEXT,
           created_at       INTEGER NOT NULL,
           expires_at       INTEGER NOT NULL
         )`,
      );
      await db.execute(
        `CREATE TABLE IF NOT EXISTS proposals (
           id           TEXT PRIMARY KEY,
           batch_id     TEXT NOT NULL REFERENCES proposal_batches(id) ON DELETE CASCADE,
           thread_id    TEXT NOT NULL,
           content      TEXT NOT NULL,
           annotation   TEXT,
           ref_block_id TEXT,
           sort_order   INTEGER NOT NULL
         )`,
      );
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_proposals_batch ON proposals(batch_id, sort_order ASC)',
      );
    },
  },
  {
    // v11 (DESIGN_FOLLOW_UP §3.2): two nullable columns on `threads`, nothing else. Both
    // default to NULL on every existing row, and NULL brief means follow-up is off — so a
    // database that walks this step comes out behaving exactly as it did before, which is
    // the property that makes an interrupted run harmless.
    from: 10,
    to: 11,
    name: 'add-follow-up-brief',
    run: async (db) => {
      for (const col of ['follow_up_brief TEXT', 'follow_up_state TEXT']) {
        try {
          await db.execute(`ALTER TABLE threads ADD COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] ${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v12 (DESIGN_WORKBENCH §4.1): one brand-new table, and not one column of an existing
    // table moves — so a database that walks this step comes out behaving exactly as it
    // did before, and an interrupted run leaves every block, thread and workspace as it
    // was. CREATE ... IF NOT EXISTS is each step's own guard.
    from: 11,
    to: 12,
    name: 'add-engine-runs',
    run: async (db) => {
      await db.execute(
        `CREATE TABLE IF NOT EXISTS engine_runs (
           id               TEXT PRIMARY KEY,
           action           TEXT NOT NULL,
           thread_id        TEXT,
           engine           TEXT NOT NULL,
           model            TEXT,
           outcome          TEXT NOT NULL,
           result_text      TEXT,
           detail           TEXT,
           blocks_written   INTEGER NOT NULL DEFAULT 0,
           proposals_queued INTEGER NOT NULL DEFAULT 0,
           cost_usd         REAL,
           input_tokens     INTEGER,
           output_tokens    INTEGER,
           started_at       INTEGER NOT NULL,
           finished_at      INTEGER NOT NULL,
           reviewed_at      INTEGER
         )`,
      );
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_engine_runs_thread ON engine_runs(thread_id, finished_at DESC)',
      );
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_engine_runs_time ON engine_runs(finished_at DESC)',
      );
      // DESIGN_WORKBENCH §4.3 — the per-project opt-out for automatic maintenance. NULL on
      // every existing row, and NULL means "follow the master switch", which is off by
      // default: this migration cannot start anything spending money on its own.
      try {
        await db.execute('ALTER TABLE threads ADD COLUMN auto_maintain INTEGER');
      } catch (e) {
        console.info('[db] auto_maintain: not added (likely exists)', e);
      }
    },
  },
  {
    // v13 (DESIGN_CONTEXT_HYGIENE §3.1): supersession. Two nullable columns on `blocks` and
    // nothing else — no row is rewritten, no existing column changes meaning, and NULL in
    // both is exactly the behaviour every reader had before v13 (`ref_kind` NULL reads as
    // 'cites'). That is what makes an interrupted run harmless: a database that walks half
    // of this step behaves identically to one that walked none of it.
    from: 12,
    to: 13,
    name: 'add-block-supersession',
    run: async (db) => {
      for (const col of ['stale_at INTEGER', 'ref_kind TEXT']) {
        try {
          await db.execute(`ALTER TABLE blocks ADD COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] ${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v14 (DESIGN_CONTEXT_HYGIENE §9.3 拍板乙): who wrote a block's annotation. One nullable
    // column, no row rewritten — and deliberately NO backfill: NULL means "unknown", which
    // readers resolve through the block's own `source`, so an interrupted run and a complete
    // one behave identically and no user data is touched (2026-05-29 wipe class).
    from: 13,
    to: 14,
    name: 'add-annotation-author',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE blocks ADD COLUMN annotation_by TEXT');
      } catch (e) {
        console.info('[db] annotation_by: not added (likely exists)', e);
      }
      // 拍板甲 (§9.3): a proposal may now carry the correction relation it wants the
      // approved block to have. NULL on every existing row = a plain citation, which is
      // what every queued proposal already meant.
      try {
        await db.execute('ALTER TABLE proposals ADD COLUMN ref_kind TEXT');
      } catch (e) {
        console.info('[db] proposals.ref_kind: not added (likely exists)', e);
      }
    },
  },
  {
    // v15 (DESIGN_PROJECT_FILES, Ocean 2026-08-08) — an attachment stops belonging to a block
    // and starts belonging to the project.
    //
    // ⚠️⚠️ THIS IS THE FIRST MIGRATION IN THIS REGISTRY THAT DESTROYS ANYTHING. Every step
    // above is additive and an interrupted run of one is indistinguishable from a complete
    // run. This one deletes rows (`kind='url'`, §5.1 ③, Ocean's explicit answer (c) on
    // 2026-08-08) and drops a column. So the order below is not arbitrary:
    //
    //   1. backfill thread_id from the block BEFORE anything is destroyed — if the process
    //      dies here, nothing has been lost and the step re-runs from the top;
    //   2. delete the url rows;
    //   3. only then drop the index and the column.
    //
    // ⚠️ `deleteUrlAttachments` counts what it removed and stashes it in `pendingNotices`
    // (§5.1 ③ point 2: links must not evaporate silently).
    //
    // ⚠️ KNOWN AND ACCEPTED DIVERGENCE: on a MIGRATED database `thread_id` ends up nullable
    // and without the ON DELETE CASCADE that schema.sql gives a FRESH one. SQLite cannot add
    // NOT NULL or a foreign key to an existing column, and the alternative — rebuilding the
    // table — would mean dropping and recreating a table that an FTS index hangs off, i.e.
    // a far bigger blast radius than the constraint is worth here. The cascade in particular
    // is theoretical: threads are soft-deleted (`deleted_at`), never DELETEd, so it has
    // never once fired. The assertion at the end of this step is what actually holds the
    // invariant, and `createAttachment` is the only writer.
    from: 14,
    to: 15,
    name: 'move-attachments-to-thread',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE attachments ADD COLUMN thread_id TEXT');
      } catch (e) {
        console.info('[db] attachments.thread_id: not added (likely exists)', e);
      }
      try {
        await db.execute('ALTER TABLE attachments ADD COLUMN ai_access INTEGER NOT NULL DEFAULT 0');
      } catch (e) {
        console.info('[db] attachments.ai_access: not added (likely exists)', e);
      }
      // Step 1 — inherit the owning block's project. Guarded on the column still existing,
      // because a resumed run may already have dropped it.
      const cols = await db.select<{ name: string }[]>('PRAGMA table_info(attachments)');
      if (cols.some((c) => c.name === 'block_id')) {
        await db.execute(
          `UPDATE attachments
              SET thread_id = (SELECT b.thread_id FROM blocks b WHERE b.id = attachments.block_id)
            WHERE thread_id IS NULL`,
        );
      }
      // Step 2 — the url kind is retired (§5.1 ③). Explicit DELETE, never a silent one:
      // whatever this removes is reported to the user on the next start.
      const urls = await db.select<{ c: number }[]>(
        "SELECT COUNT(*) AS c FROM attachments WHERE kind = 'url'",
      );
      const urlCount = urls[0]?.c ?? 0;
      if (urlCount > 0) {
        await db.execute("DELETE FROM attachments WHERE kind = 'url'");
        pendingMigrationNotices.push({ kind: 'url-attachments-removed', count: urlCount });
        console.warn(`[db] v15: removed ${urlCount} url attachment(s) (DESIGN_PROJECT_FILES §5.1 ③)`);
      }
      // An attachment whose block had already gone has nothing to inherit. ON DELETE CASCADE
      // should have taken it years ago; if one is still here it is unreachable either way.
      const orphans = await db.select<{ c: number }[]>(
        'SELECT COUNT(*) AS c FROM attachments WHERE thread_id IS NULL',
      );
      const orphanCount = orphans[0]?.c ?? 0;
      if (orphanCount > 0) {
        await db.execute('DELETE FROM attachments WHERE thread_id IS NULL');
        console.warn(`[db] v15: removed ${orphanCount} attachment(s) whose block no longer exists`);
      }
      // Step 3 — now, and only now, the old ownership goes. The index has to go first:
      // SQLite refuses to drop a column any index mentions.
      await db.execute('DROP INDEX IF EXISTS idx_attachments_block');
      try {
        await db.execute('ALTER TABLE attachments DROP COLUMN block_id');
      } catch (e) {
        console.info('[db] attachments.block_id: not dropped (likely already gone)', e);
      }
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_attachments_thread ON attachments(thread_id, created_at ASC)',
      );
      // The assertion DESIGN_PROJECT_FILES §3.1 asks for, and the same shape as v13's
      // "every block still counts". A row with no project is not reachable from anywhere.
      const left = await db.select<{ c: number }[]>(
        'SELECT COUNT(*) AS c FROM attachments WHERE thread_id IS NULL',
      );
      if ((left[0]?.c ?? 0) > 0) {
        throw new Error(
          `[db] v15 migration left ${left[0]?.c} attachment(s) with no project — refusing to stamp the version`,
        );
      }
    },
  },
  {
    // §5-5 (Ocean 2026-08-08): record when a summary was written. Purely additive — existing
    // summaries keep a NULL, because there is no honest value to backfill them with.
    from: 15,
    to: 16,
    name: 'add-summary-written-at',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE threads ADD COLUMN summary_at INTEGER');
      } catch (e) {
        console.info('[db] summary_at: not added (likely exists)', e);
      }
    },
  },
  {
    // 旧账 §5-3 (Ocean 2026-08-13): reminders for dates written inside a block's text. One
    // CREATE TABLE and nothing else — the dates are re-read from the blocks themselves, so
    // this step cannot touch a row of the user's library.
    from: 16,
    to: 17,
    name: 'add-date-dismissals',
    run: async (db) => {
      await db.execute(
        `CREATE TABLE IF NOT EXISTS date_dismissals (
           block_id   TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
           due_at     INTEGER NOT NULL,
           created_at INTEGER NOT NULL,
           PRIMARY KEY (block_id, due_at)
         )`,
      );
    },
  },
  {
    // DESIGN_PROJECT_FILES §3.4 (phase three) — the queue an AI's request to read a file
    // waits in. One CREATE TABLE, nothing else: no existing row is read or touched, and a
    // database that stops halfway is indistinguishable from one that never started.
    from: 17,
    to: 18,
    name: 'add-file-access-requests',
    run: async (db) => {
      await db.execute(
        `CREATE TABLE IF NOT EXISTS file_access_requests (
           id            TEXT PRIMARY KEY,
           request_id    TEXT NOT NULL,
           client        TEXT NOT NULL DEFAULT '',
           thread_id     TEXT NOT NULL,
           attachment_id TEXT NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
           why           TEXT NOT NULL DEFAULT '',
           created_at    INTEGER NOT NULL,
           expires_at    INTEGER NOT NULL
         )`,
      );
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_file_access_requests ON file_access_requests(request_id, created_at ASC)',
      );
    },
  },
  {
    // 决定 5 (HANDOFF §4-1) — where an AI's proposed rewrite of the follow-up brief waits.
    // Purely additive, and deliberately three columns nobody backfills: a project with no
    // suggestion is NULL everywhere, which is every project the moment this lands.
    from: 18,
    to: 19,
    name: 'add-follow-up-brief-suggestion',
    run: async (db) => {
      for (const col of [
        'follow_up_brief_suggested TEXT',
        'follow_up_brief_suggested_by TEXT',
        'follow_up_brief_suggested_at INTEGER',
      ]) {
        try {
          await db.execute(`ALTER TABLE threads ADD COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] ${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v20 (DESIGN_MCP_INTENT_ROUTING §4.6, Ocean 拍板乙) — where a block came from outside
    // the library, and when it should be looked at again. Six nullable columns across two
    // tables, no backfill, nothing rewritten: NULL is what every existing row means (the
    // user typed it, or an AI wrote it before this shipped), so a half-run of this step and
    // a complete one are indistinguishable. Not the 2026-05-29 wipe class (§6.3-9).
    from: 19,
    to: 20,
    name: 'add-block-provenance',
    run: async (db) => {
      const cols = ['source_url TEXT', 'retrieved_at INTEGER', 'recheck_after INTEGER'];
      for (const table of ['blocks', 'proposals']) {
        for (const col of cols) {
          try {
            await db.execute(`ALTER TABLE ${table} ADD COLUMN ${col}`);
          } catch (e) {
            console.info(`[db] ${table}.${col}: not added (likely exists)`, e);
          }
        }
      }
    },
  },
  {
    // v21 (Ocean 2026-08-10, 拍板「标到哪句话」) — which sentence in the cited block a
    // correction is aimed at. One nullable column on each of the two tables that carry a
    // correction, no backfill: NULL is what every existing row means (nobody said), and it
    // renders exactly as v13 did. Same class as v20 — a half-run and a complete run are
    // indistinguishable, not the 2026-05-29 wipe class (§6.3-9).
    from: 20,
    to: 21,
    name: 'add-corrected-quote',
    run: async (db) => {
      for (const table of ['blocks', 'proposals']) {
        try {
          await db.execute(`ALTER TABLE ${table} ADD COLUMN corrected_quote TEXT`);
        } catch (e) {
          console.info(`[db] ${table}.corrected_quote: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v22 (DESIGN_FOLLOW_UP §8.7, Ocean 2026-08-16「合成一份清单」) — what a project follows
    // up stops being one blob of text in `threads.follow_up_brief` and becomes one row per
    // line in `follow_up_items`, so a single line can be pointed at, answered and reopened.
    //
    // ⚠️⚠️ This is the only step in M5 that can touch a real library, so it is ADDITIVE ONLY:
    // CREATE TABLE plus INSERTs. It does not UPDATE `threads`, does not touch `blocks`, and
    // above all does not rebuild a table — a rebuild branch is what emptied the live library
    // on 2026-05-29 (§6.3-9). `follow_up_brief` is left exactly as it was and simply stops
    // being read; the user's lines exist in both places afterwards, and that is deliberate:
    // if this step is ever wrong, the original text is still sitting there untouched.
    //
    // Re-runnable: a crash between the CREATE and the INSERTs resumes on the next launch
    // (user_version is only checkpointed after the whole step), and the backfill skips any
    // project that already has rows, so a half-run never doubles a line.
    from: 21,
    to: 22,
    name: 'split-follow-up-brief-into-items',
    run: async (db) => {
      await db.execute(`
        CREATE TABLE IF NOT EXISTS follow_up_items (
          id              TEXT PRIMARY KEY,
          thread_id       TEXT NOT NULL,
          text            TEXT NOT NULL,
          why             TEXT,
          standing        INTEGER NOT NULL DEFAULT 0,
          fingerprint     TEXT NOT NULL,
          status          TEXT NOT NULL,
          proposed_by     TEXT,
          sort_order      INTEGER NOT NULL,
          created_at      INTEGER NOT NULL,
          approved_at     INTEGER,
          last_raised_at  INTEGER,
          answered_at     INTEGER,
          answer_block_id TEXT,
          outcome         TEXT
        )`);
      await db.execute(`
        CREATE INDEX IF NOT EXISTS idx_follow_up_items_thread
          ON follow_up_items(thread_id, status, sort_order)`);

      const threads = await db.select<{ id: string; follow_up_brief: string }[]>(
        `SELECT id, follow_up_brief FROM threads
          WHERE follow_up_brief IS NOT NULL AND TRIM(follow_up_brief) <> ''`,
      );
      const now = Date.now();
      for (const t of threads) {
        const already = await db.select<{ c: number }[]>(
          'SELECT COUNT(*) AS c FROM follow_up_items WHERE thread_id = $1',
          [t.id],
        );
        if ((already[0]?.c ?? 0) > 0) continue;
        // Every line the user had approved is a STANDING watch: that is what a brief was.
        // The numbering the old textarea wrote ("1. …") is display, not content — it is
        // stripped here so a line does not carry a stale ordinal once rows can be reordered.
        const lines = t.follow_up_brief
          .split('\n')
          .map((l) => l.replace(/^\s*\d+[.、)]\s*/, '').trim())
          .filter((l) => l.length > 0);
        for (const [i, line] of lines.entries()) {
          await db.execute(
            `INSERT INTO follow_up_items
               (id, thread_id, text, why, standing, fingerprint, status, proposed_by,
                sort_order, created_at, approved_at)
             VALUES ($1, $2, $3, NULL, 1, $4, 'open', NULL, $5, $6, $6)`,
            [nanoid(), t.id, line, followUpFingerprint(line), i, now],
          );
        }
        console.info(`[db] v22: ${lines.length} follow-up line(s) carried across for ${t.id}`);
      }
    },
  },
  {
    // v23 (DESIGN_WORKSPACE_PACK §4, Ocean 2026-08-15「可以在每个工作区内再新建工作区」) —
    // workspaces stop being flat. One nullable column, nothing else: every existing
    // workspace reads back as NULL = top level, which is exactly what it was, so this step
    // is behaviour-neutral by construction.
    //
    // ⚠️ ADD COLUMN only — no table rebuild. A rebuild branch is what emptied the live
    // library on 2026-05-29; there is no version of "add a parent pointer" that needs one.
    from: 22,
    to: 23,
    name: 'add-workspace-parent-id',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE workspaces ADD COLUMN parent_id TEXT');
      } catch (e) {
        console.info('[db] workspaces.parent_id: not added (likely exists)', e);
      }
    },
  },
  {
    // v24 (COMPRESS-UX-R2-2026-08-22 §1a): 压缩前的原文跟着块走 + 压过的时间。
    //
    // ⚠️⚠️ **这一步一个字的用户数据都不写** —— 只加两个空列（2026-05-29 那次抹库之后
    // 定下的规矩）。两列都可空、都没有默认值，所以：
    //   * 往前：老库走一遍这一步，每一行的两列都是 NULL，读出来就是「没压过」；
    //   * 往回：`ALTER TABLE ... DROP COLUMN` 两句就能退回 v23，⛔ 而且退回不丢任何
    //     v23 就有的数据（新列只装 v24 之后压缩留下的东西）。
    // ⚠️ 退回之后**原文备份会一起没掉** —— 要退版本，先把库拷一份。
    from: 23,
    to: 24,
    name: 'add-block-original-content',
    run: async (db) => {
      for (const col of ['original_content TEXT', 'compressed_at INTEGER']) {
        try {
          await db.execute(`ALTER TABLE blocks ADD COLUMN ${col}`);
        } catch (e) {
          console.info(`[db] blocks.${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v25 (WORKPLAN §2.S2, Ocean 2026-08-24): AI 提「整条取代」的那条队列。
    //
    // ⚠️⚠️ **ADD 一张新表，别的一个字都不动** —— 和 v22 建 `follow_up_items` 同一条路
    // （那一步上写着理由：2026-05-29 抹库是**重建表**那条分支干的，所以这里只有
    // `CREATE TABLE IF NOT EXISTS`，没有 UPDATE、没有回填、⛔ 没有任何 rebuild 分支）。
    //
    // 往回怎么走：`DROP TABLE supersede_proposals` 一句退回 v24，⛔ 而且退回不丢任何
    // v24 就有的数据 —— 这张表只装「还没被人点过」的提案，本来就是 7 天自己过期的东西。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`IF NOT EXISTS` 再跑一遍
    // 什么都不会发生。
    from: 24,
    to: 25,
    name: 'add-supersede-proposals',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS supersede_proposals (
        id             TEXT PRIMARY KEY,
        thread_id      TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
        stale_block_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
        by_block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
        client         TEXT NOT NULL DEFAULT '',
        why            TEXT NOT NULL DEFAULT '',
        quote_stale    TEXT NOT NULL,
        quote_new      TEXT NOT NULL,
        retyped        INTEGER NOT NULL DEFAULT 0,
        created_at     INTEGER NOT NULL,
        expires_at     INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_supersede_proposals_thread
        ON supersede_proposals(thread_id, created_at ASC)`);
    },
  },
  {
    // v26 (WORKPLAN §2.S8, Ocean 2026-08-24)：一句话「这块整体是什么」，进搜索命中。
    //
    // ⚠️⚠️ **ADD COLUMN only，没有回填、⛔ 没有 rebuild 分支** —— 和 v21 / v24 逐字同一条路
    // （2026-05-29 抹库是重建表那条分支干的）。两张表各加一个可空列：
    //   * 往前：老库走一遍这一步，每一行都是 NULL，读出来就是「还没有人写过这一句」；
    //   * 往回：`ALTER TABLE ... DROP COLUMN gist` 两句退回 v25，⛔ 而且不丢任何 v25 就有的数据。
    //
    // ⚠️ ⛔ **不碰 `blocks_fts`**：那是个 external-content 索引，列是逐个点名的
    // （`content, annotation`），所以加列不会让它错位，而这一列本来也不该进它 ——
    // 落点是「命中之后多说一句这块是什么」，不是「多一处能被匹配到的地方」。
    from: 25,
    to: 26,
    name: 'add-block-gist',
    run: async (db) => {
      for (const table of ['blocks', 'proposals']) {
        try {
          await db.execute(`ALTER TABLE ${table} ADD COLUMN gist TEXT`);
        } catch (e) {
          console.info(`[db] ${table}.gist: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v27 (WORKPLAN §2.V1, Ocean 2026-08-25)：上次读到哪儿，按项目记，存 30 天。
    //
    // ⚠️⚠️ **ADD 一张新表，别的一个字都不动** —— 和 v22 / v25 逐字同一条路
    // （2026-05-29 抹库是**重建表**那条分支干的，所以这里只有 `CREATE TABLE IF NOT EXISTS`，
    // 没有 UPDATE、没有回填、⛔ 没有任何 rebuild 分支）。
    //
    // ⛔ 为什么是新表而不是往 `blocks` 加列：`blocks` 是这个库最贵的一张表，而这一行是
    // 「30 天后自己过期、随时可以整张丢掉」的东西 —— 寿命和块本身根本不是一回事。
    //
    // 往回怎么走：`DROP TABLE read_positions` 一句退回 v26，⛔ 而且退回不丢任何 v26 就有的
    // 数据 —— 这张表只装浏览位置，丢了最多是下次打开项目回到底部（也就是 v26 的行为）。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`IF NOT EXISTS` 再跑一遍什么都不会发生。
    from: 26,
    to: 27,
    name: 'add-read-positions',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS read_positions (
        thread_id     TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
        block_id      TEXT NOT NULL,
        last_block_at INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
      )`);
    },
  },
  {
    // v28 (WORKPLAN §2.Q1, Ocean 2026-08-25)：引用带上「为什么引它」+ 摘要分得出是谁写的。
    //
    // ⚠️⚠️ **ADD COLUMN only，没有回填、⛔ 没有 rebuild 分支** —— 和 v21 / v24 / v26 逐字
    // 同一条路（2026-05-29 抹库是**重建表**那条分支干的）。三个可空列：
    //   * `blocks.ref_note` / `proposals.ref_note` —— 引用的理由，要跟着队列过审批
    //     （`corrected_quote` / `gist` 就是这么带的，少了 proposals 那一半 = 审批之后理由没了）；
    //   * `blocks.gist_by` —— 摘要是谁写的。⛔ **proposals 不加这一列**：待审的摘要
    //     只有一种来路（AI 写的 `propose_blocks`），批准时按 'ai' 落地就够，
    //     多存一列等于多一处能 drift 的地方。
    //   * 往前：老库每一行都是 NULL —— `ref_note` 读出来是「没人写过理由」（界面退回 `gist`），
    //     `gist_by` 读出来是「不知道」，⚠️ 而那些**确实全是 AI 写的**（v26–v27 期间 `gist`
    //     只有 `add_block` 一条写入路径），所以读的那一头按 'ai' 待。
    //   * 往回：`ALTER TABLE ... DROP COLUMN` 三句退回 v27，⛔ 不丢任何 v27 就有的数据。
    //
    // ⚠️ ⛔ **不碰 `blocks_fts`**：external-content 索引的列是逐个点名的（`content, annotation`），
    // 加列不会让它错位；而这两列本来也不该进它 —— 一句「为什么引它」不是要被搜到的东西。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`ALTER TABLE ADD COLUMN` 撞上
    // 已存在的列会抛，catch 掉再跑一遍什么都不会发生（v26 逐字同一个写法）。
    from: 27,
    to: 28,
    name: 'add-ref-note-and-gist-by',
    run: async (db) => {
      const cols: Array<[string, string]> = [
        ['blocks', 'ref_note'],
        ['proposals', 'ref_note'],
        ['blocks', 'gist_by'],
      ];
      for (const [table, col] of cols) {
        try {
          await db.execute(`ALTER TABLE ${table} ADD COLUMN ${col} TEXT`);
        } catch (e) {
          console.info(`[db] ${table}.${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v29 (F2 施工单 §3.2 ④ + §3.3 三, Ocean 2026-08-30 单独批准过这一次动库)：
    // 引用的「已经审过」记号 + 「谁引用了我」那条反查的索引。
    //
    // ⚠️⚠️ **ADD COLUMN + CREATE INDEX，没有回填、⛔ 没有 rebuild 分支** —— 和
    // v21 / v24 / v26 / v28 逐字同一条路（2026-05-29 抹库是**重建表**那条分支干的）。
    //   * `blocks.ref_reviewed_stale_at` —— 按下「保留为历史引用」那一刻，**被引块的
    //     `stale_at`**。⛔ 不是布尔，理由在 `schema.sql` 那一列的注释里（改引不继承、
    //     目标重新退役要再问一次，布尔两条都答错）。
    //   * `idx_blocks_ref_block` —— 入向边是**全库**反查（真库 58 条边 30 条跨项目），
    //     用不上 `idx_blocks_thread`。部分索引：全库只有 58 行非空。
    //   * ⛔ `proposals` 不加这一列：待审的提案从来没有被审过。
    //   * 往前：老库每一行都是 NULL —— 读出来是「这条引用没被审过」，也就是 v28 的行为
    //     （§3.2 ② 那 5 条待审边照旧全部出现）。⛔ 不回填。
    //   * 往回：`ALTER TABLE blocks DROP COLUMN ref_reviewed_stale_at` +
    //     `DROP INDEX idx_blocks_ref_block` 退回 v28，⛔ 不丢任何 v28 就有的数据 ——
    //     丢的只是「审过没有」，最多是那几条边重新进一次待审队列。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`ADD COLUMN` 撞上已存在的列
    // 会抛、catch 掉；`CREATE INDEX IF NOT EXISTS` 再跑一遍什么都不会发生。
    from: 28,
    to: 29,
    name: 'add-ref-reviewed-and-ref-block-index',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE blocks ADD COLUMN ref_reviewed_stale_at INTEGER');
      } catch (e) {
        console.info('[db] blocks.ref_reviewed_stale_at: not added (likely exists)', e);
      }
      await db.execute(
        'CREATE INDEX IF NOT EXISTS idx_blocks_ref_block ON blocks(ref_block_id) WHERE ref_block_id IS NOT NULL',
      );
    },
  },
  {
    // v30 (P5 任务书 P5-1, Ocean 2026-09-30 §9.2 第 6、9、10 条 + 10-03 四条)：
    // 项目文件能挂在某一块上、记下是谁加的、留出「被哪个文件取代」的位置。
    //
    // ⚠️⚠️ **ADD COLUMN only，没有回填、⛔ 没有 rebuild 分支、⛔ 没有外键** —— 和
    // v21 / v24 / v26 / v28 / v29 逐字同一条路（2026-05-29 抹库是**重建表**那条分支干的）。
    // 四个可空列，`schema.sql` 那一段写了每一列的意思：
    //   * `anchor_block_id` —— 挂在哪一块。⛔ 不叫 `block_id`：v15 刚用 `DROP COLUMN` 去掉过
    //     一列同名的（那时文件只属于某一块），v14→v15 那一步和老库测试样本都按名字认它。
    //   * `added_by` / `superseded_by` / `superseded_at` —— 谁加的、被谁取代、何时取代。
    //   * ⛔ 不加外键：真库的 `thread_id` 是 v15 用 ALTER 加的，本来就没有外键；
    //     块删了文件怎么办由 `blocksStore` 的删块路径管（P5-3），不交给级联。
    //   * 往前：老库每一行四列都是 NULL —— 读出来是「挂在项目、用户加的、没被取代」，
    //     也就是 v29 的行为（v15 起只有文件选择器和访达拖入两条路能加文件，都是用户）。
    //   * 往回：`ALTER TABLE attachments DROP COLUMN` 四句退回 v29，⛔ 不丢任何 v29 就有的
    //     数据 —— 丢的只是「挂在哪一块」（文件全部回到挂在项目）和「谁加的」。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`ADD COLUMN` 撞上已存在的列
    // 会抛、catch 掉再跑一遍什么都不会发生（v28 逐字同一个写法）。
    from: 29,
    to: 30,
    name: 'add-attachment-anchor-and-provenance',
    run: async (db) => {
      const cols: Array<[string, string]> = [
        ['anchor_block_id', 'TEXT'],
        ['added_by', 'TEXT'],
        ['superseded_by', 'TEXT'],
        ['superseded_at', 'INTEGER'],
      ];
      for (const [col, type] of cols) {
        try {
          await db.execute(`ALTER TABLE attachments ADD COLUMN ${col} ${type}`);
        } catch (e) {
          console.info(`[db] attachments.${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v31 (P6 任务书 P6-1, Ocean 2026-10-06 批准这一次动库，HANDOFF §9.2 第 31 条)：
    // AI 提的文件 —— 「把这个路径挂进项目 / 挂到某一块」和「用新文件取代旧文件」—— 排队等点头。
    //
    // ⚠️⚠️ **只有 `CREATE TABLE IF NOT EXISTS` + 它自己的索引**，⛔ 已有的表一列不动、没有回填、
    // ⛔ 没有 rebuild 分支 —— 和 v25（`supersede_proposals`）/ v27（`read_positions`）同一条路
    // （2026-05-29 抹库是**重建表**那条分支干的）。`schema.sql` 那一段写了每一列的意思。
    //   * 一张表装两种提议（`kind`），一次调用一行 = 一张卡。
    //   * ⛔ 外键只指 `attachments`（被取代的那个旧文件没了，提议跟着没）；`thread_id` /
    //     `anchor_block_id` 不设外键 —— 项目软删、块删了由读的那一头和点头那一刻核。
    //   * 往前：老库没有这张表 = 没有待审的文件提议，也就是 v30 的行为。
    //   * 往回：`DROP TABLE file_proposals` 一句退回 v30，⛔ 不丢任何 v30 就有的数据 ——
    //     丢的只是还没点头的提议（它们本来 7 天后也会自己过期）。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`IF NOT EXISTS` 再跑一遍
    // 什么都不会发生。
    from: 30,
    to: 31,
    name: 'add-file-proposals',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS file_proposals (
        id              TEXT PRIMARY KEY,
        kind            TEXT NOT NULL,
        client          TEXT NOT NULL DEFAULT '',
        thread_id       TEXT NOT NULL,
        path            TEXT NOT NULL,
        size_bytes      INTEGER NOT NULL,
        anchor_block_id TEXT,
        supersedes_id   TEXT REFERENCES attachments(id) ON DELETE CASCADE,
        why             TEXT NOT NULL DEFAULT '',
        created_at      INTEGER NOT NULL,
        expires_at      INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_file_proposals_thread
        ON file_proposals(thread_id, created_at ASC)`);
    },
  },
  {
    // v32 (P7 任务书 P7-2, Ocean 2026-10-07 批准这一次动库，HANDOFF §9.2 第 40–44 条)：三样，
    // ⚠️⚠️ **只有两句 `ADD COLUMN` + 一张新表和它自己的索引**，⛔ 已有的列一个不改、没有回填、
    // ⛔ 没有 rebuild 分支（2026-05-29 抹库是**重建表**那条分支干的）。`schema.sql` 写了每一列的意思。
    //   * `blocks.replaced_by_block_id`（P7-3）：旧块记住被哪一块整条取代 —— 「取代」不再占
    //     新块那一格，一块新的能取代好几块。
    //   * `supersede_proposals.suggested_kind`（P7-4）：AI 建议的是「取代」还是「更正」。
    //   * `block_images`（P7-6）：块里的图片，原图存进库文件。
    //   * 往前：老库两列都是 NULL = 没被取代过（或是 v32 以前、记在新块 `ref_kind` 上的取代）/
    //     建议的是取代（v31 时这张表只装取代）；没有图片表 = 没有图片。也就是 v31 的行为。
    //   * 往回：`ALTER TABLE blocks DROP COLUMN replaced_by_block_id`、
    //     `ALTER TABLE supersede_proposals DROP COLUMN suggested_kind`、`DROP TABLE block_images`
    //     三句退回 v31，⛔ 不丢任何 v31 就有的数据 —— 丢的只是 v32 以后的取代记在哪（那些旧块
    //     仍是退役的，只是不再写「被第 n 块取代」）、建议的种类和图片。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`ADD COLUMN` 撞上已存在的列会抛、
    // catch 掉（v30 逐字同一个写法），`IF NOT EXISTS` 再跑一遍什么都不会发生。
    from: 31,
    to: 32,
    name: 'add-block-replacement-suggested-kind-and-images',
    run: async (db) => {
      const cols: Array<[string, string, string]> = [
        ['blocks', 'replaced_by_block_id', 'TEXT'],
        ['supersede_proposals', 'suggested_kind', 'TEXT'],
      ];
      for (const [table, col, type] of cols) {
        try {
          await db.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
        } catch (e) {
          console.info(`[db] ${table}.${col}: not added (likely exists)`, e);
        }
      }
      await db.execute(`CREATE TABLE IF NOT EXISTS block_images (
        id          TEXT PRIMARY KEY,
        block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
        position    INTEGER NOT NULL,
        bytes       BLOB NOT NULL,
        format      TEXT NOT NULL,
        width       INTEGER NOT NULL,
        height      INTEGER NOT NULL,
        size_bytes  INTEGER NOT NULL,
        created_at  INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_block_images_block
        ON block_images(block_id, position ASC)`);
    },
  },
  {
    // v33 (P9 任务书 P9-2, Ocean 2026-10-10 批准这一次动库，HANDOFF §9.2 第 63 条：「只给文件表加两列」)：
    // 文件挪了 Spool 能跟着找到（P9-3），找不到的右栏能主动说、用户点过「知道了」就不再说（P9-4）。
    // ⚠️⚠️ **只有两句 `ADD COLUMN`**，⛔ 别的表、别的列一个不动、⛔ 不往里填任何东西、⛔ 没有 rebuild
    // 分支（2026-05-29 抹库是**重建表**那条分支干的）。`schema.sql` 那一段写了每一列的意思：
    //   * `target_identity`（BLOB）：系统用来认出这个文件的那段字节（Mac 的书签 / Windows 的卷号 +
    //     文件号）。⚠️ BLOB —— 前端的 tauri-plugin-sql 搬不了字节，只由 Rust 自己的连接读写（P9-3）。
    //   * `target_notice`（TEXT）：还要告诉用户的事，JSON —— 跟到了新位置、还没看过（带着旧路径），
    //     或者用户已经确认过这个文件丢了。
    //   * 往前：老库两列都是 NULL = 还没记身份（运行时第一次看到还在原处的文件就补记）/ 没什么要说的。
    //   * 往回：`ALTER TABLE attachments DROP COLUMN` 两句退回 v32，⛔ 不丢任何 v32 就有的数据 ——
    //     丢的只是身份（文件再挪就只能按名字找）和「跟上了 / 确认过」那两种标记。
    //
    // ⚠️ 半跑一次和跑完一次分不出来，而这正是安全的那一类：`ADD COLUMN` 撞上已存在的列会抛、
    // catch 掉（v30 / v32 逐字同一个写法）。
    from: 32,
    to: 33,
    name: 'add-attachment-identity-and-notice',
    run: async (db) => {
      const cols: Array<[string, string]> = [
        ['target_identity', 'BLOB'],
        ['target_notice', 'TEXT'],
      ];
      for (const [col, type] of cols) {
        try {
          await db.execute(`ALTER TABLE attachments ADD COLUMN ${col} ${type}`);
        } catch (e) {
          console.info(`[db] attachments.${col}: not added (likely exists)`, e);
        }
      }
    },
  },
  {
    // v34 (P9E 任务书 P9E-1, Ocean 2026-10-15 第 119 – 123 条)：私密项目。
    // ⚠️⚠️ **只有一句 `ADD COLUMN`**，⛔ 别的表、别的列一个不动、⛔ 不往里填任何东西（默认 0 =
    // 每个项目照旧公开，迁移不替用户藏任何东西）、⛔ 没有 rebuild 分支。`schema.sql` 那一段写了意思。
    //   * 往回：`ALTER TABLE threads DROP COLUMN private` 一句退回 v33，⛔ 不丢任何 v33 就有的数据 ——
    //     丢的只是「哪几个项目是私密的」。
    //   * ⚠️ 选「库里加一列」而不是写进 settings.json，是因为 MCP 的版本闸是双向的：库一到 v34，
    //     换装前就开着的旧 `--mcp` 进程每次调用都报「库比服务新」，不会因为不认识这一列而把私密
    //     项目交出去。
    // 半跑一次和跑完一次分不出来：撞上已存在的列会抛、catch 掉（v33 逐字同一个写法）。
    from: 33,
    to: 34,
    name: 'add-thread-private',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE threads ADD COLUMN private INTEGER NOT NULL DEFAULT 0');
      } catch (e) {
        console.info('[db] threads.private: not added (likely exists)', e);
      }
    },
  },
  {
    // v35 (P9G 任务书 P9G-1, Ocean 2026-10-16 第 125 – 131 条)：AI 提议把一个太长的项目拆成几个
    // 子项目，排队等用户在待审里点头。
    // ⚠️⚠️ **只有 `CREATE TABLE IF NOT EXISTS` + 它自己的索引**，⛔ 已有的表一列不动、没有回填、
    // ⛔ 没有 rebuild 分支 —— 和 v31（`file_proposals`）同一条路。`schema.sql` 那一段写了每一列的意思。
    //   * 往前：老库没有这张表 = 没有待审的拆分提议，也就是 v34 的行为。
    //   * 往回：`DROP TABLE split_proposals` 一句退回 v34，⛔ 不丢任何 v34 就有的数据 ——
    //     丢的只是还没点头的拆分提议（它们本来 7 天后也会自己过期）。
    // 半跑一次和跑完一次分不出来：`IF NOT EXISTS` 再跑一遍什么都不会发生。
    from: 34,
    to: 35,
    name: 'add-split-proposals',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS split_proposals (
        id          TEXT PRIMARY KEY,
        thread_id   TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
        client      TEXT NOT NULL DEFAULT '',
        why         TEXT NOT NULL,
        plan        TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_split_proposals_thread
        ON split_proposals(thread_id, created_at ASC)`);
    },
  },
  {
    // v36 (P9Y 任务书 A1, Ocean 2026-10-25 第 206、208 条，「按推荐」)：项目连一个文件夹 + 挂上的文件改了重抽。
    // ⚠️⚠️ **两张新表 `CREATE TABLE IF NOT EXISTS` + 它们的索引，外加 `attachments` 两句 `ADD COLUMN`**，
    // ⛔ 已有的列一个不动、没有回填、⛔ 没有 rebuild 分支 —— v31 / v33 / v35 同一条路。`schema.sql` 那一段
    // 写了每一列的意思。
    //   * 往前：老库没有这两张表 = 没有项目连着文件夹；两列是 NULL = 抽字时没记大小和时间（运行时退回去
    //     比「修改时间晚于 extracted_at」）。
    //   * 往回：`DROP TABLE folder_links` + `DROP TABLE folders` + 两句 `ALTER TABLE attachments DROP COLUMN`
    //     退回 v35，⛔ 不丢任何 v35 就有的数据 —— 丢的只是连着的文件夹（SPOOL.md 还在文件夹里）和那两个数。
    // 半跑一次和跑完一次分不出来：`IF NOT EXISTS` 再跑什么都不发生，`ADD COLUMN` 撞上已有的列会抛、catch 掉。
    from: 35,
    to: 36,
    name: 'add-folders-and-extraction-stamp',
    run: async (db) => {
      for (const [col, type] of [
        ['extracted_size', 'INTEGER'],
        ['extracted_mtime', 'INTEGER'],
      ] as const) {
        try {
          await db.execute(`ALTER TABLE attachments ADD COLUMN ${col} ${type}`);
        } catch (e) {
          console.info(`[db] attachments.${col}: not added (likely exists)`, e);
        }
      }
      await db.execute(`CREATE TABLE IF NOT EXISTS folders (
        id             TEXT PRIMARY KEY,
        path           TEXT NOT NULL,
        identity       BLOB,
        git_exclude    INTEGER NOT NULL DEFAULT 0,
        pointer_claude INTEGER NOT NULL DEFAULT 0,
        pointer_agents INTEGER NOT NULL DEFAULT 0,
        protocol_hash  TEXT,
        snapshot       TEXT NOT NULL DEFAULT '{}',
        synced_at      INTEGER NOT NULL,
        state_cache    TEXT NOT NULL DEFAULT '{}',
        created_at     INTEGER NOT NULL
      )`);
      await db.execute(`CREATE TABLE IF NOT EXISTS folder_links (
        thread_id   TEXT PRIMARY KEY REFERENCES threads(id) ON DELETE CASCADE,
        folder_id   TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        is_primary  INTEGER NOT NULL DEFAULT 0,
        state_files TEXT NOT NULL DEFAULT '[]',
        created_at  INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_folder_links_folder
        ON folder_links(folder_id, created_at ASC)`);
    },
  },
  {
    // v37 (P9Y 第二轮, Ocean 2026-10-25 第 210 条「需要整个工作区直接连接到一个项目文件夹上」)：连到文件夹的
    // 改成工作区。⚠️⚠️ **一张新表 `CREATE TABLE IF NOT EXISTS` + 它的索引，外加一句把 v36 的连接搬过来的
    // `INSERT OR IGNORE … SELECT`**；⛔ 已有的表一列不动、⛔ 不删任何行（`folder_links` 留着不用，v36 没发过版，
    // 真库里它是空的）、⛔ 没有 rebuild 分支。
    //   * 搬法：v36 的每条「项目 → 文件夹」变成「这个项目所在的工作区 → 文件夹」；同一个工作区有好几条时留最早
    //     的那条（`OR IGNORE` + 按建立时间排），那个项目当主项目，现状文件照搬。
    //   * 往回：`DROP TABLE workspace_folders` 退回 v36，⛔ 不丢任何 v36 就有的数据（`folder_links` 一行没动）。
    // 半跑一次和跑完一次分不出来：`IF NOT EXISTS` 和 `OR IGNORE` 再跑一遍什么都不多。
    from: 36,
    to: 37,
    name: 'add-workspace-folders',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS workspace_folders (
        workspace_id      TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
        folder_id         TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        primary_thread_id TEXT,
        state_files       TEXT NOT NULL DEFAULT '[]',
        created_at        INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_workspace_folders_folder
        ON workspace_folders(folder_id, created_at ASC)`);
      await db.execute(`INSERT OR IGNORE INTO workspace_folders
          (workspace_id, folder_id, primary_thread_id, state_files, created_at)
        SELECT t.workspace_id, l.folder_id, l.thread_id, l.state_files, l.created_at
          FROM folder_links l JOIN threads t ON t.id = l.thread_id
         ORDER BY l.is_primary DESC, l.created_at ASC`);
    },
  },
  {
    // v38（P15-2，Ocean 2026-11-06 选甲，HANDOFF §9.2 第 254 条）：AI 提议把一个工作区连到一个文件夹（或换它的
    // 现状文件），用户在待审里点了才连。⚠️⚠️ **只有一张新表 `CREATE TABLE IF NOT EXISTS` + 它自己的索引**，⛔ 已有的表
    // 一列不动、没有回填、⛔ 没有 rebuild 分支（2026-05-29 抹库是**重建表**那条分支干的）。`schema.sql` 写了每一列的意思。
    //   * 往前：老库没有这张表 = 没有待审的文件夹提议，也就是 v37 的行为。
    //   * 往回：`DROP TABLE folder_proposals` 一句退回 v37，⛔ 不丢任何 v37 就有的数据 —— 丢的只是还没点头的提议
    //     （它们本来 7 天后也会自己过期）。
    // 半跑一次和跑完一次分不出来：`IF NOT EXISTS` 再跑一遍什么都不会发生。
    from: 37,
    to: 38,
    name: 'add-folder-proposals',
    run: async (db) => {
      await db.execute(`CREATE TABLE IF NOT EXISTS folder_proposals (
        id                TEXT PRIMARY KEY,
        kind              TEXT NOT NULL,
        client            TEXT NOT NULL DEFAULT '',
        workspace_id      TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        path              TEXT NOT NULL,
        state_files       TEXT NOT NULL DEFAULT '[]',
        primary_thread_id TEXT,
        why               TEXT NOT NULL DEFAULT '',
        created_at        INTEGER NOT NULL,
        expires_at        INTEGER NOT NULL
      )`);
      await db.execute(`CREATE INDEX IF NOT EXISTS idx_folder_proposals_workspace
        ON folder_proposals(workspace_id, created_at ASC)`);
    },
  },
  {
    // v39（P16-1，Ocean 2026-11-09 选乙，HANDOFF 第 271 条）：块记下「最后修改时间」，接着聊的 AI 才认得出
    // 「#5 刚改过」。⚠️⚠️ **只有一句 ADD COLUMN（可空、没有默认值、没有回填）**；⛔ 已有的列一个不动、⛔ 不重建表、
    // ⛔ 没有 rebuild 分支（2026-05-29 抹库是重建表那条分支干的）。谁写这一列见 schema.sql 那一段。
    //   * 往前：老库的块全是 NULL = 「建好之后没被改过」—— 迁移之前改过的，库里本来就没记，不编。
    //   * 往回：`ALTER TABLE blocks DROP COLUMN edited_at` 一句退回 v38，⛔ 不丢任何 v38 就有的数据。
    // 半跑一次和跑完一次分不出来：列已经在就跳过（和 v34 同一个写法）。
    from: 38,
    to: 39,
    name: 'add-block-edited-at',
    run: async (db) => {
      try {
        await db.execute('ALTER TABLE blocks ADD COLUMN edited_at INTEGER');
      } catch (e) {
        console.info('[db] blocks.edited_at: not added (likely exists)', e);
      }
    },
  },
];

// Returns true only when the fresh-install path ran (empty DB rebuilt from schema.sql)
// — the one moment the tutorial thread may be seeded (§Task 3, 2026-07-09: never on an
// existing database; the 2026-05-29 wipe class of bugs is exactly re-running seeds
// against user data).
const migrateSchema = async (db: Database, backupPrefix = 'spool'): Promise<boolean> => {
  const rows = await db.select<{ user_version: number }[]>('PRAGMA user_version');
  let current = rows[0]?.user_version ?? 0;
  if (current === SCHEMA_VERSION) {
    console.info(`[db] schema version ${current} matches; no rebuild`);
    return false;
  }

  // The schema is about to change. Snapshot first so every path below — the additive
  // registry steps AND the destructive rebuild — is recoverable. A brand-new library
  // (version 0 and not one row) has nothing to recover and gets none (P9X,
  // DISCOVERED-20261020-5); version 0 WITH rows is the refusal below, which needs one.
  if (current !== 0 || (await countExistingUserRows(db)) > 0) {
    await backupDbBeforeMigration(db, current, backupPrefix);
  }

  // Walk the registry. Each completed step checkpoints user_version (PRAGMA doesn't
  // accept bound parameters; `to` is a code-local integer).
  while (current < SCHEMA_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === current);
    if (!step) break;
    console.warn(`[db] migration ${step.name}: v${step.from} -> v${step.to}`);
    await step.run(db);
    await db.execute(`PRAGMA user_version = ${step.to}`);
    current = step.to;
  }
  if (current === SCHEMA_VERSION) {
    console.info(`[db] migrations complete; user_version now ${current}`);
    return false;
  }

  // Unrecognized schema version — the one path that can destroy everything. It must never
  // run against a populated database. A version we don't know how to migrate from is almost
  // always a build/database skew (e.g. launching an older commit whose SCHEMA_VERSION is
  // below this database's user_version); silently dropping here is exactly how real user
  // data was lost on 2026-05-29. Only a genuinely empty database (fresh install, no rows)
  // is safe to build from scratch.
  const existing = await countExistingUserRows(db);
  if (existing > 0) {
    throw new Error(
      `[db] refusing to rebuild: on-disk schema version ${current} is not recognized ` +
        `(expected ${SCHEMA_VERSION}) and the database already holds ${existing} user rows. ` +
        `No tables were dropped. This usually means the app was started from a build whose ` +
        `SCHEMA_VERSION differs from this database — open the matching build, or migrate ` +
        `deliberately. A snapshot was just written next to spool.db.`,
    );
  }

  console.warn(`[db] schema version ${current} != ${SCHEMA_VERSION}; empty DB, building fresh`);
  for (const t of TABLES_TO_DROP) {
    await db.execute(`DROP TABLE IF EXISTS ${t}`);
  }
  await applySchema(db);
  await db.execute(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  console.info(`[db] schema rebuilt; user_version set to ${SCHEMA_VERSION}`);
  return true;
};

// Test-only export (§19.3): lets the node:sqlite-backed Vitest cases drive the real
// migration walk against historical schemas. Never called outside tests.
export const __migrateSchemaForTest = migrateSchema;

// What version of the schema this build understands. Read by the import path so it can
// say WHICH side is out of date when a library arrives from a newer build.
export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSION;

// Bring a staged import up to this build's schema, reusing the whole migration registry
// (DESIGN_LIBRARY_TRANSFER §2.2 — the reason the export format needs no compatibility
// story of its own). Returns true if the file turned out to be empty and was rebuilt,
// which for an import means "nothing to merge".
export const migrateStagedImport = (db: Database): Promise<boolean> =>
  migrateSchema(db, 'spool.import');

// Idempotent base-data guarantee: at least one workspace (the Inbox) and at least one
// thread (the capture target). Runs at startup, and again after a deletion — so deleting
// the capture-target thread, or every thread / the Inbox workspace, self-heals by
// recreating an empty Inbox rather than leaving capture with no target.
const seedDefaults = async (db: Database, lang: SeedLanguage): Promise<void> => {
  const now = Date.now();

  const wsRows = await db.select<{ c: number }[]>(
    'SELECT COUNT(*) AS c FROM workspaces WHERE deleted_at IS NULL',
  );
  let wsId: string;
  if ((wsRows[0]?.c ?? 0) === 0) {
    wsId = nanoid();
    await db.execute(
      'INSERT INTO workspaces (id, title, sort_order, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [wsId, INBOX_TITLE[lang], 0, now, now],
    );
  } else {
    const first = await db.select<{ id: string }[]>(
      'SELECT id FROM workspaces WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC LIMIT 1',
    );
    wsId = first[0]!.id;
  }

  const thRows = await db.select<{ c: number }[]>(
    'SELECT COUNT(*) AS c FROM threads WHERE deleted_at IS NULL',
  );
  if ((thRows[0]?.c ?? 0) === 0) {
    await db.execute(
      `INSERT INTO threads (id, workspace_id, title, status, is_capture_target, created_at, updated_at)
       VALUES ($1, $2, $3, 'active', 1, $4, $5)`,
      [nanoid(), wsId, UNSORTED_TITLE[lang], now, now],
    );
  }
};

// Public entry point for the same guarantee, called by the stores after a deletion.
export const ensureBaseData = async (): Promise<void> => {
  await seedDefaults(await getDb(), seedLanguage);
};

// Tutorial thread for a brand-new install (Task 3, Ocean 2026-07-09 #5). Seeded ONLY
// from the fresh-DB rebuild path — never by seedDefaults' self-heal, so deleting it is
// final and re-launching / clearing data can't resurrect it. The blocks are the manual:
// each one teaches the gesture it demonstrates (content finalized with Ocean).
interface SeedBlock {
  content: string;
  annotation?: string;
  pinned?: boolean;
  // Replacement copy for platforms whose capture gesture and permissions differ from macOS
  // (2026-08-18, Windows port: double-tap Ctrl, no Input Monitoring grant). It sits HERE,
  // next to the text it replaces, rather than being picked out by index at seed time: the two
  // are one sentence written twice, and an index would keep pointing at whatever ends up in
  // that slot after the next edit.
  offMac?: string;
  // The block exactly as an earlier version seeded it (macOS form; `annotation` left out = it had
  // none). Seeded rows never change, so libraries created before a wording fix still hold the old
  // text — and the language switch below matches byte for byte, so without this it would find no
  // match and skip the whole thread for every one of them. Matching accepts it; the switch writes
  // the current wording. (2026-11-11, v0.8.0: the guide stopped saying "ships no AI of its own".)
  // A list once a block has been reworded more than once (2026-11-19, P22A: the Chinese was
  // retranslated from the English), so every earlier library is still recognised.
  formerly?: SeedText | SeedText[];
}
type SeedText = { content: string; annotation?: string };
interface SeedThread {
  title: string;
  summary: string;
  // Earlier seeded wordings, same reason as a block's `formerly` (P22A): the switch finds the
  // thread by title and keeps a user-written summary, so both must recognise the old text.
  formerTitles?: string[];
  formerSummaries?: string[];
  blocks: SeedBlock[];
}
const formerVersions = (b: SeedBlock): SeedText[] =>
  b.formerly === undefined ? [] : Array.isArray(b.formerly) ? b.formerly : [b.formerly];

// The tutorial is DATABASE ROWS, not UI copy — what gets seeded on first launch is what
// that install reads forever, so it cannot be re-rendered per platform later the way
// `t()` re-renders a label. Hence one pass here, applied at module load so that seeding,
// `TUTORIAL_SOURCES`, and the language switch's byte-for-byte matcher all read the same
// text. (If only the seed were adjusted, a language switch would find no block matching
// and silently skip the whole thread — the failure this file's own header warns about.)
//
// Two things happen: key caps follow the platform like everywhere else, and any block
// carrying `offMac` is swapped whole. The second is not cosmetic — the capture block tells a
// macOS user to double-tap ⌥ and to grant Input Monitoring; Windows captures with double-tap
// Ctrl and needs no such grant, so the sentence is rewritten rather than key-cap-substituted.
// It is block 2 of the guide, i.e. the first instruction a new user follows, and the macOS
// wording would send a Windows user after a permission that isn't there.
const platformTutorial = (
  raw: Record<SeedLanguage, { source: string; gesture: SeedThread; mcp: SeedThread }>,
): typeof raw => {
  if (IS_MAC) return raw;
  const caps = (c: { content: string; annotation?: string }) => ({
    content: localizeKeyCaps(c.content),
    ...(c.annotation === undefined ? {} : { annotation: localizeKeyCaps(c.annotation) }),
  });
  const block = (b: SeedBlock): SeedBlock => ({
    ...b,
    ...caps({ content: b.offMac ?? b.content, annotation: b.annotation }),
    ...(b.formerly === undefined ? {} : { formerly: formerVersions(b).map(caps) }),
  });
  const thread = (s: SeedThread): SeedThread => ({ ...s, blocks: s.blocks.map(block) });
  return Object.fromEntries(
    Object.entries(raw).map(([lang, copy]) => [
      lang,
      { source: copy.source, gesture: thread(copy.gesture), mcp: thread(copy.mcp) },
    ]),
  ) as typeof raw;
};

// 任务二 A2 (2026-07-12, Ocean-approved): the MCP scenarios get their own thread —
// one copy-paste phrase per block, the annotation naming the tool behind it. The
// thread is its own demo material (its review phrase asks the AI to read it).
const TUTORIAL: Record<SeedLanguage, { source: string; gesture: SeedThread; mcp: SeedThread }> = platformTutorial({
  zh: {
    source: 'Spool 指南',
    gesture: {
      title: '欢迎使用 Spool',
      summary: '快速上手：捕捉 → 整理 → 打包 → 交给你的 AI。随时可删。',
      // P22A: retranslated; libraries seeded earlier still carry this.
      formerSummaries: ['新手教程：捕捉 → 整理 → 打包 → MCP 互通；可随时整条删除'],
      blocks: [
        {
          content:
            'Spool 是一个上下文工作台：把零散材料捕捉进项目，需要用 AI 时，随时把整个项目打包成现成的上下文。除非你自己打开通道——比如连接 AI 客户端，或开启 AI 引擎——否则数据都只留在这台电脑上。',
          annotation: '这一行灰字就是批注——你自己的话。打包时会原封不动地一起传给 AI。',
          formerly: [
            {
              content:
                'Spool 是一张上下文工作台：把散落的资料捕进「项目」，需要 AI 时一键打包成完整上下文。你的数据存在本机；只有你自己打开的路（接上的 AI 客户端、开启的 AI 引擎）才会把内容交给 AI。',
              annotation: '这条灰字就是「批注」——你自己的话，打包时会原样保留给 AI。',
            },
            {
              content:
                'Spool 是一张上下文工作台：把散落的资料捕进「项目」，需要 AI 时一键打包成完整上下文。它自己不带 AI——你的数据永远只在本机。',
              annotation: '这条灰字就是「批注」——你自己的话，打包时会原样保留给 AI。',
            },
          ],
        },
        {
          content:
            '捕捉：在任意软件里选中文字，按 ⌘C 复制，再快速连按两下 ⌥（Option）——内容就会存进你的捕捉目标项目。这需要在「系统设置」里打开两个开关：点顶部横幅里的按钮，分别打开「输入监控」和「辅助功能」，两个都打开后，再点那里的「重启 Spool」。',
          // v0.8.2 (DISCOVERED-20261112-1): the banner never had an「打开捕捉」button — it has one
          // button per switch, and offers the restart once the user has been to System Settings.
          formerly: [
            {
              content:
                '捕捉：在任何应用选中文字按 ⌘C，再快速双击 ⌥（Option）——内容自动落进「捕捉目标」项目。这一步要在系统设置里开两个开关：点顶部横幅上的两个按钮，打开「输入监控」和「辅助功能」，两个都打开之后点横幅上的「重启 Spool」。',
            },
            {
              content:
                '捕捉：在任何应用选中文字按 ⌘C，再快速双击 Ctrl——内容自动落进「捕捉目标」项目。也可以在设置 → 快捷键里加一个快捷键。',
            },
            {
              content:
                '捕捉：在任何应用选中文字按 ⌘C，再快速双击 ⌥（Option）——内容自动落进「捕捉目标」项目。这一步需要「输入监听」权限：点顶部横幅的「打开捕捉」开启，授权后完全退出 Spool 再打开。',
            },
          ],
          // Windows 有自己的双击手势——双击 Ctrl（double_tap_win.rs），但没有「输入监控」这类
          // 权限要开，所以这一句是重写的而不是替词：手势和 Mac 一样是双击一个修饰键，只是键不同，
          // 而且不需要那句授权说明。第一条教程里的动作，读完就能做。
          offMac:
            '捕捉：在任意软件里选中文字，按 ⌘C 复制，再快速连按两下 Ctrl——内容就会存进你的捕捉目标项目。你也可以在「设置 → 快捷键」里添加快捷键。',
        },
        {
          content:
            '写一句批注：捕捉弹窗打开时，光标已经停在批注框里——直接写下你的想法，按 Enter 就行。你自己的思考比摘录本身更有价值，以后交给任何一个 AI，这些话都会标明出自你手。不想写？点一下弹窗外面就能跳过。',
          formerly: [
            {
              content:
                '留下想法：捕捉弹窗里光标已经在批注框里，直接打字写下你此刻的想法，Enter 保存——你的话比摘录本身更值钱，AI 也会优先看它。不想写就点旁边任意处跳过。',
            },
          ],
        },
        {
          content:
            '用 📌 置顶重要的块（打包结果里它们排在最前面，放在 Pinned Blocks 那一节）；选中文字就能==像这样==加上高亮；每个块都可以附带一条批注。试着取消置顶这一块吧！',
          pinned: true,
          formerly: [
            {
              content:
                '重要的块点 📌 置顶（打包时进入 Key Points）；选中文字可以高亮==像这样==；每个块都能写批注。试试取消这条的置顶！',
            },
          ],
        },
        {
          content:
            '按 ⌘⇧P 可以把整个项目整理成结构化的上下文，直接粘贴给任何 AI——网页版 AI 也行，不用安装任何东西，也不用配置。你可以打包全部内容，也可以只打包置顶的块，或是最近 7 天、30 天的内容。',
          formerly: [
            {
              content:
                '⌘⇧P 把整个项目变成结构化上下文，粘给任何 AI 就能用——网页版也行，不用装东西、不用配置。可以打包全部，也可以只打包置顶的、或者最近 7 天 / 30 天的。',
            },
            {
              content:
                '⌘⇧P 把整个项目变成结构化上下文，粘给任何 AI 就能用——网页版也行，不用装东西、不用配置。可选范围（仅置顶/近 7 天）与任务模板。',
            },
          ],
        },
        {
          content:
            '可选步骤：打开「设置 → MCP」，一键连接你常用的 AI 客户端。上面的打包功能已经包含了全部核心能力——MCP 只是帮你省去手动粘贴的步骤：直接对你的 AI 说「读一下我的欢迎项目」，它就能自己查阅、搜索，并把结论写回项目里。AI 写入的块都会带有来源标注，绝不会和你自己写的内容混在一起。',
          formerly: [
            {
              content:
                '（可选）设置 → MCP，一键接上你在用的 AI 客户端。上一步的打包已经是全部功能，MCP 只是省掉每次粘贴：接好后对 AI 说「读一下我的欢迎项目」，它自己就能查阅、检索、替你归档结论。AI 写入的块会带来源标签，和你自己的笔记始终分得清。',
            },
          ],
        },
      ],
    },
    mcp: {
      title: '让 AI 在 Spool 里替你干活',
      summary: '每个块一个场景：把引号里的话复制发给你的 AI 就行。随时可删。',
      // P22A: the Chinese was retranslated from the English; libraries seeded earlier still carry these.
      formerTitles: ['让 AI 用上你的 Spool'],
      formerSummaries: ['一块一个场景：引号里的话照抄给 AI；可随时整条删除'],
      blocks: [
        {
          content:
            '整个项目讲的都是那个可选步骤：打开「设置 → MCP」，一键连接你常用的 AI 客户端（连接后重启该客户端即可生效）。跳过这一步也不会少任何功能——按 ⌘⇧P 就能把项目打包发给任何 AI，包括网页版；连接 MCP 只是省去手动粘贴的麻烦。下面每个块对应一个场景，引号里的话可以直接原样复制去用。',
          annotation: '以上操作用只读权限就够了；如果想让 AI 往里写回内容，再把「允许 AI 写入」打开就行。',
          pinned: true,
          formerly: [
            {
              content:
                '这一整个项目讲的是可选的那一步：设置 → MCP，一键接上你在用的 AI 客户端（重启那个客户端才生效）。不接也不缺功能——⌘⇧P 打包粘给任何 AI 的网页版一样能用，接上只是省掉每次粘贴。下面每块一个场景，引号里的话可以照抄。',
              annotation: 'AI 只读接入即可用；要让它代写，需另开「允许 AI 写入」。',
            },
            {
              content:
                '这一整个项目讲的是可选的那一步：设置 → MCP，一键接上你在用的 AI 客户端（重启那个客户端才生效）。不接也不缺功能——⌘⇧P 打包粘给任何 AI 的网页版一样能用，接上只是省掉每次粘贴。下面每块一个场景，引号里的话可以照抄。Spool 本体不带 AI，数据始终在本机。',
              annotation: 'AI 只读接入即可用；要让它代写，需另开「允许 AI 写入」。',
            },
          ],
        },
        {
          content:
            '回顾进度、接着往下做：「帮我梳理一下〈让 AI 在 Spool 里替你干活〉这个项目，然后出两道题考考我。」把项目名换成你自己的项目，它就成了你的复习卡。',
          annotation: '这会调用 get_pack：AI 会拿到整个项目的结构化简报，置顶的块和你的批注都在里面。',
          formerly: [
            {
              content:
                '复习与接续：「帮我复习〈让 AI 用上你的 Spool〉这个项目，再考我两个问题」——把标题换成你自己的项目，就是你的复习卡。',
              annotation: '背后是 get_pack：AI 拿到整个项目的结构化简报，置顶块和你的批注都在里面。',
            },
          ],
        },
        {
          content: '回顾这一周：「我最近都在忙些什么？」',
          annotation: '这会调用 get_digest：生成一份跨项目简报——包含最近 7 天新增的块，以及一直置顶的关键块。',
          formerly: [
            {
              content:
                '回顾一周：「我最近一周在忙什么？」',
              annotation: '背后是 get_digest：跨项目简报，近 7 天各项目的新块加常驻置顶锚点。',
            },
          ],
        },
        {
          content:
            '当场存进项目：「把这条结论存进我的〈XX〉项目，并写明它为什么重要。」（需要开启「允许 AI 写入」。）',
          annotation:
            '这会调用 add_block：AI 写入的块会带有「Claude · MCP」来源标注，不会和你自己的内容混在一起；如果结论是基于之前的块得出的，它还会附上引用。',
          formerly: [
            {
              content:
                '随手归档：「把刚才这段结论存进〈XX〉项目，批注一句为什么重要」（需打开「允许 AI 写入」）。',
              annotation: '背后是 add_block：AI 写入的块带「Claude · MCP」来源标签，永远和你手写的分得清；它还会用引用标注结论依据的旧块。',
            },
          ],
        },
        {
          content: '找东西、查重复：「我之前在哪个项目里写过 XX？」「帮我查查有没有重复存过同样的内容。」',
          annotation:
            '这会调用 search_blocks / find_similar_blocks：查重只负责出报告——合并始终由你自己在 Spool 里动手。',
          formerly: [
            {
              content:
                '找与查重：「XX 这个主题我记在哪个项目？」「帮我看看有没有重复收藏的内容」',
              annotation: '背后是 search_blocks / find_similar_blocks：查重只出报告，合并始终由你在 Spool 里动手。',
            },
          ],
        },
        {
          content: '检查资料库：「帮我的资料库做个体检。」',
          annotation: '这会调用 check_library：生成一份只读报告，排查漏出的内部 ID 和失效的引用，不会改动任何内容。',
          formerly: [
            {
              content:
                '库体检：「给我的思簿做个体检」',
              annotation: '背后是 check_library：只读报告内部 id 泄漏与失效引用，不改你一个字。',
            },
          ],
        },
      ],
    },
  },
  en: {
    source: 'Spool Guide',
    gesture: {
      title: 'Welcome to Spool',
      summary: 'Quick tour: capture → sort → pack → hand it to your AI. Delete any time.',
      blocks: [
        {
          content:
            'Spool is a workbench for context: capture scattered material into a project, then pack the whole project into one ready-made context whenever you need an AI. Your data stays on this machine unless you open a route yourself — an AI client you connect, or an AI engine you switch on.',
          annotation:
            'This grey line is an annotation — your own words. Packing passes them to the AI exactly as written.',
          formerly: {
            content:
              'Spool is a workbench for context: capture scattered material into a project, then pack the whole project into one ready-made context whenever you need an AI. Spool ships no AI of its own — your data never leaves this machine.',
            annotation:
              'This grey line is an annotation — your own words. Packing passes them to the AI exactly as written.',
          },
        },
        {
          content:
            'Capture: select text in any app and press ⌘C, then quickly double-tap ⌥ (Option) — it lands in your capture-target project. This needs two switches in System Settings: press "Open Input Monitoring" and "Open Accessibility" in the banner at the top, and once both are on, press "Restart Spool" there.',
          formerly: {
            content:
              'Capture: select text in any app and press ⌘C, then quickly double-tap ⌥ (Option) — it lands in your capture-target project. This needs the Input Monitoring permission: press "Turn on capture" in the banner at the top, then fully quit Spool and reopen.',
          },
          offMac:
            'Capture: select text in any app and press ⌘C, then quickly double-tap Ctrl — it lands in your capture-target project. You can also add a shortcut in Settings → Shortcuts.',
        },
        {
          content:
            "Leave a note: the capture popup opens with the cursor already in the note box — just type what you're thinking and press Enter. Your own words are worth more than the excerpt, and every AI you hand them to sees them marked as yours. Don't want one? Click anywhere else to skip.",
          // P22A (Ocean 第 394 条): the pack prints a note under its excerpt, so "read first" was not true.
          formerly: {
            content:
              "Leave a note: the capture popup opens with the cursor already in the note box — just type what you're thinking and press Enter. Your own words are worth more than the excerpt, and AIs read them first. Don't want one? Click anywhere else to skip.",
          },
        },
        {
          content:
            'Pin the blocks that matter with 📌 (they come first in the pack, under Pinned Blocks); select text to highlight it ==like this==; every block can carry an annotation. Try unpinning this one!',
          pinned: true,
          // P22A: the pack section has been called Pinned Blocks, not Key Points, for a long time.
          formerly: {
            content:
              'Pin the blocks that matter with 📌 (they lead the pack as Key Points); select text to highlight it ==like this==; every block can carry an annotation. Try unpinning this one!',
          },
        },
        {
          content:
            '⌘⇧P turns the whole project into structured context you can paste into any AI — a browser tab works, with nothing to install and nothing to configure. Pack all of it, or only the pinned blocks, or the last 7 or 30 days.',
          formerly: {
            content:
              '⌘⇧P turns the whole project into structured context you can paste into any AI — a browser tab works, with nothing to install and nothing to configure. Pick a range (pinned only / last 7 days) and a task template.',
          },
        },
        {
          content:
            'Optional: Settings → MCP, and connect whichever AI client you use in one click. Packing above is already the full feature set — MCP only saves you the pasting: tell your AI "read my welcome project" and it looks things up, searches, and files conclusions back on its own. Blocks written by an AI carry a source tag, so they never blur with your own notes.',
        },
      ],
    },
    mcp: {
      title: 'Put your AI to work on Spool',
      summary: 'One scenario per block: copy the line in quotes to your AI. Delete any time.',
      blocks: [
        {
          content:
            'This whole project is about the optional step: Settings → MCP, and connect whichever AI client you use in one click (restart that client to apply). Skipping it costs you no features — ⌘⇧P packs the project for any AI, a browser tab included; connecting only saves you the pasting. One scenario per block below, and the line in quotes is meant to be copied as-is.',
          annotation:
            'Read-only access is enough for all of this; to let the AI write back, turn on "Allow AI writes" as well.',
          pinned: true,
          formerly: {
            content:
              'This whole project is about the optional step: Settings → MCP, and connect whichever AI client you use in one click (restart that client to apply). Skipping it costs you no features — ⌘⇧P packs the project for any AI, a browser tab included; connecting only saves you the pasting. One scenario per block below, and the line in quotes is meant to be copied as-is. Spool ships no AI of its own; your data stays on this machine.',
            annotation:
              'Read-only access is enough for all of this; to let the AI write back, turn on "Allow AI to write" as well.',
          },
        },
        {
          content:
            'Review and pick up where you left off: "Walk me through my \'Put your AI to work on Spool\' project, then quiz me on two things." Swap in one of your own projects and it becomes your revision card.',
          annotation:
            'That runs get_pack: the AI gets the whole project as a structured brief, pinned blocks and your annotations included.',
        },
        {
          content: 'Look back on a week: "What have I been working on lately?"',
          annotation:
            'That runs get_digest: a brief across projects — the last 7 days of new blocks, plus the standing pinned anchors.',
        },
        {
          content:
            'File something on the spot: "Save that conclusion into my \'XX\' project and note why it matters." (Needs "Allow AI writes".)',
          annotation:
            'That runs add_block: blocks written by an AI carry a "Claude · MCP" source tag and never blur with your own; it also cites the older blocks a conclusion rests on.',
          formerly: {
            content:
              'File something on the spot: "Save that conclusion into my \'XX\' project and note why it matters." (Needs "Allow AI to write".)',
            annotation:
              'That runs add_block: blocks written by an AI carry a "Claude · MCP" source tag and never blur with your own; it also cites the older blocks a conclusion rests on.',
          },
        },
        {
          content:
            'Find things, spot repeats: "Which project did I write about XX in?" "Check whether I saved the same thing twice."',
          annotation:
            'That runs search_blocks / find_similar_blocks: the duplicate check only reports — merging is always yours to do, inside Spool.',
        },
        {
          content: 'Check the library: "Run a health check on my library."',
          annotation:
            'That runs check_library: a read-only report on leaked internal ids and broken references. It changes nothing.',
          // P22A: Spool calls it the library everywhere else.
          formerly: {
            content: 'Check the library: "Run a health check on my notebook."',
            annotation:
              'That runs check_library: a read-only report on leaked internal ids and broken references. It changes nothing.',
          },
        },
      ],
    },
  },
});

const insertSeedThread = async (
  db: Database,
  wsId: string,
  thread: SeedThread,
  source: string,
  at: number,
): Promise<string> => {
  const threadId = nanoid();
  await db.execute(
    `INSERT INTO threads (id, workspace_id, title, summary, summary_source, status,
                          is_capture_target, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'user', 'active', 0, $5, $5)`,
    [threadId, wsId, thread.title, thread.summary, at],
  );
  for (let i = 0; i < thread.blocks.length; i++) {
    const b = thread.blocks[i]!;
    await db.execute(
      `INSERT INTO blocks (id, thread_id, kind, content, annotation, source, pinned, created_at)
       VALUES ($1, $2, 'text', $3, $4, $5, $6, $7)`,
      [nanoid(), threadId, b.content, b.annotation ?? null, source, b.pinned ? 1 : 0, at + i],
    );
  }
  return threadId;
};

// DESIGN_FIRST_RUN 拍板点 1: the tutorial thread this launch just seeded. Non-null
// only in the process that created the database — that is exactly "this is a first
// launch", with no extra state to persist and no way for it to leak into a later
// session. App reads it to open there instead of the empty Unsorted thread.
let firstRunThreadId: string | null = null;
export const getFirstRunThreadId = (): string | null => firstRunThreadId;

const seedTutorialThread = async (db: Database, lang: SeedLanguage): Promise<void> => {
  const ws = await db.select<{ id: string }[]>(
    'SELECT id FROM workspaces WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC LIMIT 1',
  );
  const wsId = ws[0]?.id;
  if (!wsId) return;
  const copy = TUTORIAL[lang];
  const now = Date.now();
  firstRunThreadId = await insertSeedThread(db, wsId, copy.gesture, copy.source, now);
  // The MCP thread is timestamped 10s earlier so the gesture tutorial stays on top of
  // the sidebar.
  await insertSeedThread(db, wsId, copy.mcp, copy.source, now - 10_000);
};

// Test-only export: lets Vitest exercise the seed against the node:sqlite adapter.
export const __seedTutorialThreadForTest = seedTutorialThread;
/** Test-only: the seeded copy, so a test can put a library back to an earlier wording. */
export const __tutorialForTest = TUTORIAL;

const firstWorkspaceId = async (db: Database): Promise<string | null> => {
  const ws = await db.select<{ id: string }[]>(
    'SELECT id FROM workspaces WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC LIMIT 1',
  );
  return ws[0]?.id ?? null;
};

const seedDemoProject = async (db: Database, lang: SeedLanguage): Promise<string | null> => {
  const wsId = await firstWorkspaceId(db);
  if (!wsId) return null;
  return insertDemoProject(db, wsId, lang);
};

/** Settings → 载入示例项目. Same rows as a fresh install seeds, on demand — for libraries
 *  created before §2.3 existed, and for anyone who deleted the sample and wants it back.
 *  Returns the new project's id so the caller can open it. */
export const loadDemoProject = async (lang: SeedLanguage): Promise<string | null> => {
  const db = await getDb();
  return seedDemoProject(db, lang);
};

export const __insertDemoProjectForTest = insertDemoProject;
export const __retranslateDemoProjectForTest = retranslateDemoProject;

// The provenance label every seeded tutorial block carries, in both languages. A thread
// made up entirely of these is still the tutorial as we wrote it — LogView opens those at
// the top so the guide is read from block 1, while every other thread opens at the newest
// block (Ocean 2026-08-03). The moment the user captures something of their own into the
// thread, it stops being "the tutorial" and behaves like any other project.
const TUTORIAL_SOURCES: ReadonlySet<string> = new Set(
  Object.values(TUTORIAL).map((copy) => copy.source),
);
export const isTutorialSource = (source: string | null): boolean =>
  source !== null && TUTORIAL_SOURCES.has(source);

/** The same labels, for a query that has to ask the question in SQL (lib/db/blocks.ts binds
 *  them as parameters). Handing over the VALUES keeps this set the one definition of
 *  「哪些是教程种下的」 — a second spelling in a SQL literal is what drifts. */
export const tutorialSourceLabels = (): string[] => [...TUTORIAL_SOURCES];

// Switching the UI language re-translates the tutorial threads in place (Ocean,
// 2026-08-03: "教程的语言…需要随切换语言变化"). These are database rows, not UI strings,
// so the rule that keeps this from eating anyone's work is: **only rewrite what is still
// exactly as seeded.**
//
// - A thread is found by its seeded title; renamed or deleted → skipped, and nothing is
//   ever re-created (deleting the tutorial stays final, same as before).
// - Every seeded block must still match its seeded text, annotation and source label. One
//   edited block skips the whole thread — half-translated would be worse than untouched.
// - Blocks the user captured into the thread are left alone; so are pin state, ids,
//   timestamps and `updated_at` (a language switch is not activity, it must not reorder
//   the sidebar).
//
// Returns true when anything changed, so the caller can refresh the stores.
export const retranslateTutorial = async (
  from: SeedLanguage,
  to: SeedLanguage,
): Promise<boolean> => {
  if (from === to) return false;
  const db = await getDb();
  const fromCopy = TUTORIAL[from];
  const toCopy = TUTORIAL[to];
  let changed = false;

  // §2.3's sample project follows the switch too — it is seeded rows on the same first
  // screen, and leaving it in the old language is the inconsistency the user actually sees.
  if (await retranslateDemoProject(db, from, to)) changed = true;

  for (const key of ['gesture', 'mcp'] as const) {
    const before = fromCopy[key];
    const after = toCopy[key];
    // The two languages are parallel translations; if that ever stops being true, do
    // nothing rather than pair blocks up by the wrong index.
    if (before.blocks.length !== after.blocks.length) continue;

    const titles = [before.title, ...(before.formerTitles ?? [])];
    const threads = await db.select<{ id: string; summary: string | null }[]>(
      `SELECT id, summary FROM threads WHERE title IN (${titles.map((_, i) => `$${i + 1}`).join(', ')}) AND deleted_at IS NULL`,
      titles,
    );
    const thread = threads[0];
    if (!thread) continue;

    const rows = await db.select<{ id: string; content: string; annotation: string | null }[]>(
      'SELECT id, content, annotation FROM blocks WHERE thread_id = $1 AND source = $2',
      [thread.id, fromCopy.source],
    );
    const matched: string[] = [];
    for (const seedBlock of before.blocks) {
      const seededAs = [seedBlock, ...formerVersions(seedBlock)];
      const hit = rows.find(
        (r) =>
          !matched.includes(r.id) &&
          seededAs.some(
            (s) => r.content === s.content && (r.annotation ?? null) === (s.annotation ?? null),
          ),
      );
      if (!hit) break;
      matched.push(hit.id);
    }
    if (matched.length !== before.blocks.length) continue;

    for (let i = 0; i < matched.length; i++) {
      const target = after.blocks[i]!;
      await db.execute('UPDATE blocks SET content = $1, annotation = $2, source = $3 WHERE id = $4', [
        target.content,
        target.annotation ?? null,
        toCopy.source,
        matched[i]!,
      ]);
    }
    // The summary is a separate editable field — swap it only if it is still the seeded
    // one, so a user-written card keeps their words.
    if (thread.summary !== null && [before.summary, ...(before.formerSummaries ?? [])].includes(thread.summary)) {
      await db.execute('UPDATE threads SET title = $1, summary = $2 WHERE id = $3', [
        after.title,
        after.summary,
        thread.id,
      ]);
    } else {
      await db.execute('UPDATE threads SET title = $1 WHERE id = $2', [after.title, thread.id]);
    }
    changed = true;
  }

  return changed;
};

// Only the main window initializes the database (migrations + base-data seeding). The
// overlay and collect windows run their own JS contexts and also open the DB at startup
// (the collect panel reads the capture target on mount) — on a FRESH install their
// seedDefaults raced the main window's (both saw count 0, both inserted), leaving a
// duplicate 收件箱/未分类, both flagged capture target; reproduced ~1 in 4 first
// launches. The fresh-DB rebuild inside migrateSchema is racy the same way (a late
// second rebuild would drop the first window's just-seeded rows). Single-writer init
// closes both: non-main windows open the connection and read; until main finishes, a
// fresh install's reads fail or return nothing and those surfaces already degrade
// quietly. Outside a Tauri window (tests calling initDb directly) the label probe
// throws — default to initializing.
const isMainWindow = (): boolean => {
  try {
    return getCurrentWindow().label === 'main';
  } catch {
    return true;
  }
};

const initDb = async (): Promise<Database> => {
  console.info('[db] loading sqlite:spool.db');
  const db = await Database.load('sqlite:spool.db');
  if (isMainWindow()) {
    console.info('[db] loaded; checking schema version');
    const fresh = await migrateSchema(db);
    console.info('[db] schema ready; seeding defaults');
    await seedDefaults(db, seedLanguage);
    if (fresh) {
      console.info(`[db] fresh install; seeding tutorial thread (lang=${seedLanguage})`);
      await seedTutorialThread(db, seedLanguage);
      // §2.3: the tutorial explains the gesture; this gives them something to use it on.
      // A brand-new library has nothing to pack, so ⌘⇧P — the whole point of the product
      // — has nothing to show on day one. Seeded here, inside the `fresh` branch, for the
      // same reason the tutorial is: it must never be reachable for a populated database.
      // Existing installs get it from Settings instead (loadDemoProject below).
      await seedDemoProject(db, seedLanguage);
    }
  } else {
    console.info('[db] loaded; non-main window skips migration + seeding');
  }
  console.info('[db] ready');
  return db;
};

export const getDb = (): Promise<Database> => {
  if (testDb) return Promise.resolve(testDb);
  if (!dbPromise) {
    dbPromise = initDb().catch((e) => {
      // Reset so the next caller can retry after the user fixes the underlying issue
      // (e.g. permissions). Without this, every subsequent call awaits the same rejected
      // promise forever.
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
};

// "Clear all data" danger action (§9.12). Wipes every user row in dependency order
// (deleting blocks fires the FTS delete trigger, keeping blocks_fts in sync), then
// re-seeds the empty Inbox so the app still has a capture target. The caller is
// expected to reload the window afterwards so every store re-hydrates.
export const clearAllData = async (): Promise<void> => {
  const db = await getDb();
  // v10: the review queue goes too. It names thread ids that are about to stop existing,
  // and a queue that survives "clear all data" would offer to file text into projects the
  // user just wiped.
  for (const t of ['proposals', 'proposal_batches', 'attachments', 'blocks', 'threads', 'workspaces']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  await seedDefaults(db, seedLanguage);
};
