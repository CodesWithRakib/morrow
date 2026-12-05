import { authService } from '@/infrastructure/auth/authSession';
import {
  type DbExecutor,
  runMigrations,
  setTestDatabaseExecutor,
} from '@/infrastructure/sqlite/database';
import {
  isFts5Available,
  probeFts5Support,
  resetFts5AvailabilityCache,
  sanitizeFts5Query,
  searchApprovedMemoryItems,
} from '@/infrastructure/sqlite/fts5';
import { SQLITE_MIGRATIONS } from '@/infrastructure/sqlite/migrations';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  dailyNoteRepository,
  savedReportRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';
import { createInMemorySqliteExecutor } from '@/testing/nodeSqliteExecutor';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TS_1 = '2026-12-05T09:00:00.000Z';
const TS_2 = '2026-12-05T10:00:00.000Z';

async function applyMigrationsUpTo(db: DbExecutor, maxVersion: number): Promise<void> {
  await db.execAsync(`PRAGMA foreign_keys = ON;`);
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL);`
  );
  for (const mig of SQLITE_MIGRATIONS.filter((m) => m.version <= maxVersion)) {
    await db.withTransactionAsync(async () => {
      for (const stmt of mig.statements) {
        await db.execAsync(stmt);
      }
      if (mig.apply) {
        await mig.apply(db);
      }
      await db.runAsync(
        `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);`,
        mig.version,
        mig.name,
        '2026-12-01T00:00:00.000Z'
      );
    });
  }
}

async function seedLegacyV3Data(db: DbExecutor): Promise<{ projectId: string; activityId: string }> {
  setTestDatabaseExecutor(db);
  await profileRepository.ensureProfile({
    id: USER_A,
    displayName: 'Existing Solo Dev',
    email: 'dev@example.com',
  });
  const project = await projectRepository.create(USER_A, {
    name: 'Legacy Client Portal',
    color: 'olive',
  });
  const { activity } = await activityRepository.createManualEntry(USER_A, {
    title: 'Implemented payment webhook',
    projectId: project.id,
    activityDate: '2026-12-04',
    startedAt: '2026-12-04T09:00:00.000Z',
    endedAt: '2026-12-04T10:30:00.000Z',
    durationSeconds: 5400,
  });
  await dailyNoteRepository.upsert(USER_A, {
    noteDate: '2026-12-04',
    wentWell: 'Clean webhook verification',
    needsAttention: 'Document retry backoff',
    generalNote: '',
  });
  await savedReportRepository.save(USER_A, {
    reportType: 'daily',
    title: 'Daily Report 2026-12-04',
    startDate: '2026-12-04',
    endDate: '2026-12-04',
    projectId: project.id,
    generatedContent: 'Baseline report',
    editedContent: 'Baseline report',
  });
  await db.runAsync(
    `INSERT INTO sync_metadata (id, user_id, last_sync_at, sync_cursor, updated_at)
     VALUES (?, ?, ?, ?, ?);`,
    'sync-meta-a',
    USER_A,
    '2026-12-04T12:00:00.000Z',
    '2026-12-04T12:00:00.000Z',
    '2026-12-04T12:00:00.000Z'
  );
  return { projectId: project.id, activityId: activity.id };
}

describe('MOR-002: SQLite Work Memory Migrations, FKs, ADR-002 & FTS5', () => {
  afterEach(() => {
    setTestDatabaseExecutor(null);
  });

  describe('Migration Compatibility & Safety', () => {
    test('fresh database reaches v5 cleanly and re-running runMigrations is idempotent', async () => {
      const db = createInMemorySqliteExecutor();
      await runMigrations(db);
      await runMigrations(db);

      const versions = await db.getAllAsync<{ version: number }>(
        `SELECT version FROM schema_migrations ORDER BY version ASC;`
      );
      expect(versions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5]);

      const tables = await db.getAllAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table';`
      );
      const tableSet = new Set(tables.map((t) => t.name));
      expect(tableSet.has('memory_sources')).toBe(true);
      expect(tableSet.has('memory_items')).toBe(true);
      expect(tableSet.has('memory_relations')).toBe(true);
      expect(tableSet.has('ai_artifacts')).toBe(true);
      expect(tableSet.has('memory_items_fts')).toBe(true);

      const fk = await db.getFirstAsync<{ foreign_keys: number }>(`PRAGMA foreign_keys;`);
      expect(fk?.foreign_keys).toBe(1);
    });

    test('upgrades existing v1, v2, and v3 databases to v5 while preserving all user data and sync cursors', async () => {
      for (const startVersion of [1, 2, 3]) {
        const db = createInMemorySqliteExecutor();
        await applyMigrationsUpTo(db, startVersion);
        const { projectId, activityId } = await seedLegacyV3Data(db);

        await runMigrations(db);

        const versions = await db.getAllAsync<{ version: number }>(
          `SELECT version FROM schema_migrations ORDER BY version ASC;`
        );
        expect(versions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5]);

        const proj = await projectRepository.getById(USER_A, projectId);
        expect(proj?.name).toBe('Legacy Client Portal');
        expect(proj?.total_duration_seconds).toBe(5400);

        const act = await activityRepository.getById(USER_A, activityId);
        expect(act?.title).toBe('Implemented payment webhook');

        const note = await dailyNoteRepository.getByDate(USER_A, '2026-12-04');
        expect(note?.went_well).toBe('Clean webhook verification');

        const reports = await savedReportRepository.listAll(USER_A);
        expect(reports).toHaveLength(1);

        const syncMeta = await db.getFirstAsync<{ last_sync_at: string }>(
          `SELECT last_sync_at FROM sync_metadata WHERE user_id = ?;`,
          USER_A
        );
        expect(syncMeta?.last_sync_at).toBe('2026-12-04T12:00:00.000Z');
      }
    });

    test('failed migration rolls back cleanly without partial tables or advancing schema_migrations', async () => {
      const realDb = createInMemorySqliteExecutor();
      await applyMigrationsUpTo(realDb, 3);

      let injectedFailure = false;
      const faultyDb: DbExecutor = {
        ...realDb,
        execAsync: async (sql: string) => {
          if (!injectedFailure && sql.includes('CREATE TABLE IF NOT EXISTS memory_relations')) {
            injectedFailure = true;
            throw new Error('Simulated disk write failure during v4');
          }
          return realDb.execAsync(sql);
        },
      };

      await expect(runMigrations(faultyDb)).rejects.toThrow(
        'Simulated disk write failure during v4'
      );

      const versions = await realDb.getAllAsync<{ version: number }>(
        `SELECT version FROM schema_migrations ORDER BY version ASC;`
      );
      expect(versions.map((v) => v.version)).toEqual([1, 2, 3]);

      // Neither memory_sources nor memory_items should remain after rolled-back v4
      const partialTables = await realDb.getAllAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('memory_sources', 'memory_items', 'memory_relations', 'ai_artifacts');`
      );
      expect(partialTables).toHaveLength(0);

      // Retrying on healthy executor succeeds cleanly
      await runMigrations(realDb);
      const recoveredVersions = await realDb.getAllAsync<{ version: number }>(
        `SELECT version FROM schema_migrations ORDER BY version ASC;`
      );
      expect(recoveredVersions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5]);
    });
  });

  describe('Foreign Keys, Constraints, Cross-User Ownership & Deletion Behavior', () => {
    test('enforces FKs, dedup constraints, relation XOR/self-loop rules, and rejects cross-user references', async () => {
      const db = createInMemorySqliteExecutor();
      await runMigrations(db);
      setTestDatabaseExecutor(db);

      await profileRepository.ensureProfile({ id: USER_A, displayName: 'Alice', email: 'a@test.dev' });
      await profileRepository.ensureProfile({ id: USER_B, displayName: 'Bob', email: 'b@test.dev' });

      const projA = await projectRepository.create(USER_A, { name: 'Alice Project', color: 'olive' });
      const actA = await activityRepository.createQuickNote(USER_A, {
        title: 'Alice Activity',
        projectId: projA.id,
        activityDate: '2026-12-05',
      });

      // Valid memory_source + dedup index enforcement
      await db.runAsync(
        `INSERT INTO memory_sources (id, user_id, project_id, source_type, external_id, raw_text, captured_at, created_at, updated_at)
         VALUES ('src-1', ?, ?, 'link', 'https://example.com/spec', 'Spec', ?, ?, ?);`,
        USER_A,
        projA.id,
        TS_1,
        TS_1,
        TS_1
      );
      await expect(
        db.runAsync(
          `INSERT INTO memory_sources (id, user_id, project_id, source_type, external_id, raw_text, captured_at, created_at, updated_at)
           VALUES ('src-2', ?, ?, 'link', 'https://example.com/spec', 'Duplicate', ?, ?, ?);`,
          USER_A,
          projA.id,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      // Invalid FK rejected
      await expect(
        db.runAsync(
          `INSERT INTO memory_items (id, user_id, project_id, kind, title, memory_date, occurred_at, created_at, updated_at)
           VALUES ('mem-bad-fk', ?, 'nonexistent-proj', 'note', 'Bad FK', '2026-12-05', ?, ?, ?);`,
          USER_A,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      // Invalid kind/status/resolved_at combinations rejected
      await expect(
        db.runAsync(
          `INSERT INTO memory_items (id, user_id, kind, title, status, memory_date, occurred_at, created_at, updated_at)
           VALUES ('mem-bad-status', ?, 'note', 'Bad status', 'resolved', '2026-12-05', ?, ?, ?);`,
          USER_A,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO memory_items (id, user_id, kind, title, status, resolved_at, memory_date, occurred_at, created_at, updated_at)
           VALUES ('mem-no-res-at', ?, 'blocker', 'Resolved missing ts', 'resolved', NULL, '2026-12-05', ?, ?, ?);`,
          USER_A,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      // Valid memory items for USER_A
      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, project_id, activity_id, source_id, kind, title, body, memory_date, occurred_at, created_at, updated_at)
         VALUES ('mem-a1', ?, ?, ?, 'src-1', 'decision', 'Use SQLite FTS5 with LIKE fallback', 'Works everywhere', '2026-12-05', ?, ?, ?);`,
        USER_A,
        projA.id,
        actA.id,
        TS_1,
        TS_1,
        TS_1
      );
      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, project_id, kind, title, memory_date, occurred_at, created_at, updated_at)
         VALUES ('mem-a2', ?, ?, 'blocker', 'Web FTS5 disabled in default wasm', '2026-12-05', ?, ?, ?);`,
        USER_A,
        projA.id,
        TS_2,
        TS_2,
        TS_2
      );

      // Cross-user references rejected on memory_sources, memory_items, memory_relations, ai_artifacts
      await expect(
        db.runAsync(
          `INSERT INTO memory_sources (id, user_id, project_id, source_type, raw_text, captured_at, created_at, updated_at)
           VALUES ('src-cross', ?, ?, 'manual', 'Cross leak', ?, ?, ?);`,
          USER_B,
          projA.id,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow('CROSS_USER_REFERENCE');

      await expect(
        db.runAsync(
          `INSERT INTO memory_items (id, user_id, project_id, kind, title, memory_date, occurred_at, created_at, updated_at)
           VALUES ('mem-cross-proj', ?, ?, 'note', 'Cross project', '2026-12-05', ?, ?, ?);`,
          USER_B,
          projA.id,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow('CROSS_USER_REFERENCE');

      await expect(
        db.runAsync(
          `INSERT INTO memory_items (id, user_id, activity_id, kind, title, memory_date, occurred_at, created_at, updated_at)
           VALUES ('mem-cross-act', ?, ?, 'note', 'Cross activity', '2026-12-05', ?, ?, ?);`,
          USER_B,
          actA.id,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow('CROSS_USER_REFERENCE');

      await expect(
        db.runAsync(
          `INSERT INTO ai_artifacts (id, user_id, project_id, artifact_type, title, content, source_snapshot_at, created_at, updated_at)
           VALUES ('art-cross', ?, ?, 'project_summary', 'Cross Brief', 'Leak', ?, ?, ?);`,
          USER_B,
          projA.id,
          TS_1,
          TS_1,
          TS_1
        )
      ).rejects.toThrow('CROSS_USER_REFERENCE');

      // memory_relations self-loop & XOR & cross-user rejection
      await expect(
        db.runAsync(
          `INSERT INTO memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type, created_at, updated_at)
           VALUES ('rel-self', ?, 'mem-a1', 'mem-a1', 'relates_to', ?, ?);`,
          USER_A,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO memory_relations (id, user_id, from_memory_id, to_memory_id, to_activity_id, relation_type, created_at, updated_at)
           VALUES ('rel-dual', ?, 'mem-a1', 'mem-a2', ?, 'resolves', ?, ?);`,
          USER_A,
          actA.id,
          TS_1,
          TS_1
        )
      ).rejects.toThrow();

      await expect(
        db.runAsync(
          `INSERT INTO memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type, created_at, updated_at)
           VALUES ('rel-cross', ?, 'mem-a1', 'mem-a2', 'resolves', ?, ?);`,
          USER_B,
          TS_1,
          TS_1
        )
      ).rejects.toThrow('CROSS_USER_REFERENCE');

      // Valid memory relation
      await db.runAsync(
        `INSERT INTO memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type, created_at, updated_at)
         VALUES ('rel-ok', ?, 'mem-a1', 'mem-a2', 'resolves', ?, ?);`,
        USER_A,
        TS_2,
        TS_2
      );
      const rel = await db.getFirstAsync<{ relation_type: string }>(
        `SELECT relation_type FROM memory_relations WHERE id = 'rel-ok';`
      );
      expect(rel?.relation_type).toBe('resolves');
    });

    test('ADR-002: soft-deleting an Activity detaches activity_id while preserving memories and project_id', async () => {
      const db = createInMemorySqliteExecutor();
      await runMigrations(db);
      setTestDatabaseExecutor(db);

      await profileRepository.ensureProfile({ id: USER_A, displayName: 'Alice', email: 'a@test.dev' });
      const proj = await projectRepository.create(USER_A, { name: 'Alpha', color: 'clay' });

      const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
      const timerCtx = await timerRepository.startNewTimer(USER_A, {
        title: 'Investigate deadlock',
        projectId: proj.id,
        nowMs: t0,
      });
      await timerRepository.stopAndSave(USER_A, { nowMs: t0 + 1800_000 });

      const kinds = ['note', 'decision', 'blocker', 'learning', 'next_step', 'resource'] as const;
      for (const kind of kinds) {
        await db.runAsync(
          `INSERT INTO memory_items (id, user_id, project_id, activity_id, time_session_id, kind, title, resource_url, memory_date, occurred_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-12-05', ?, ?, ?);`,
          `mem-${kind}`,
          USER_A,
          proj.id,
          timerCtx.activity.id,
          timerCtx.session.id,
          kind,
          `Preserved ${kind}`,
          kind === 'resource' ? 'https://example.com/doc' : null,
          TS_1,
          TS_1,
          TS_1
        );
      }

      await activityRepository.softDelete(USER_A, timerCtx.activity.id);

      expect(await activityRepository.getById(USER_A, timerCtx.activity.id)).toBeNull();

      const remaining = await db.getAllAsync<{
        id: string;
        project_id: string | null;
        activity_id: string | null;
        deleted_at: string | null;
        version: number;
      }>(`SELECT id, project_id, activity_id, deleted_at, version FROM memory_items WHERE user_id = ?;`, USER_A);

      expect(remaining).toHaveLength(6);
      for (const row of remaining) {
        expect(row.deleted_at).toBeNull();
        expect(row.activity_id).toBeNull();
        expect(row.project_id).toBe(proj.id);
        expect(row.version).toBe(2);
      }
    });

    test('account deletion removes User A Work Memory & FTS entries without affecting User B', async () => {
      const db = createInMemorySqliteExecutor();
      await runMigrations(db);
      setTestDatabaseExecutor(db);

      await profileRepository.ensureProfile({ id: USER_A, displayName: 'Alice', email: 'a@test.dev' });
      await profileRepository.ensureProfile({ id: USER_B, displayName: 'Bob', email: 'b@test.dev' });
      const projA = await projectRepository.create(USER_A, { name: 'A Proj', color: 'olive' });
      const projB = await projectRepository.create(USER_B, { name: 'B Proj', color: 'slate' });

      await db.runAsync(
        `INSERT INTO memory_sources (id, user_id, project_id, source_type, raw_text, captured_at, created_at, updated_at)
         VALUES ('src-a', ?, ?, 'manual', 'Alice secret', ?, ?, ?);`,
        USER_A,
        projA.id,
        TS_1,
        TS_1,
        TS_1
      );
      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, project_id, source_id, kind, title, body, memory_date, occurred_at, created_at, updated_at)
         VALUES ('mem-a1', ?, ?, 'src-a', 'decision', 'Alice token policy', 'Secret details', '2026-12-05', ?, ?, ?),
                ('mem-a2', ?, ?, 'src-a', 'learning', 'Alice second memory', 'More details', '2026-12-05', ?, ?, ?);`,
        USER_A,
        projA.id,
        TS_1,
        TS_1,
        TS_1,
        USER_A,
        projA.id,
        TS_1,
        TS_1,
        TS_1
      );
      await db.runAsync(
        `INSERT INTO memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type, created_at, updated_at)
         VALUES ('rel-a', ?, 'mem-a1', 'mem-a2', 'relates_to', ?, ?);`,
        USER_A,
        TS_1,
        TS_1
      );
      await db.runAsync(
        `INSERT INTO ai_artifacts (id, user_id, project_id, artifact_type, title, content, source_snapshot_at, created_at, updated_at)
         VALUES ('art-a', ?, ?, 'project_summary', 'Alice Brief', 'Brief text', ?, ?, ?);`,
        USER_A,
        projA.id,
        TS_1,
        TS_1,
        TS_1
      );

      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, project_id, kind, title, body, memory_date, occurred_at, created_at, updated_at)
         VALUES ('mem-b1', ?, ?, 'decision', 'Bob token policy', 'Bob isolated', '2026-12-05', ?, ?, ?);`,
        USER_B,
        projB.id,
        TS_1,
        TS_1,
        TS_1
      );

      await authService.deleteAccount(USER_A);

      for (const table of ['memory_sources', 'memory_items', 'memory_relations', 'ai_artifacts']) {
        const cntA = await db.getFirstAsync<{ c: number }>(
          `SELECT COUNT(*) AS c FROM ${table} WHERE user_id = ?;`,
          USER_A
        );
        expect(cntA?.c).toBe(0);
      }

      expect(await searchApprovedMemoryItems(db, { userId: USER_A, query: 'token' })).toHaveLength(0);
      const hitsB = await searchApprovedMemoryItems(db, { userId: USER_B, query: 'token' });
      expect(hitsB).toHaveLength(1);
      expect(hitsB[0]!.id).toBe('mem-b1');
    });
  });

  describe('FTS5 Search Indexing & LIKE Fallback', () => {
    test('FTS5 probes cleanly, indexes approved items only, syncs INSERT/UPDATE/DELETE/soft-delete, and handles malformed MATCH input', async () => {
      const db = createInMemorySqliteExecutor();
      await applyMigrationsUpTo(db, 4);

      // Seed approved + draft + rejected items BEFORE v5 runs to verify backfill
      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, kind, title, body, tags_json, review_status, memory_date, occurred_at, created_at, updated_at)
         VALUES
           ('m-approved', ?, 'decision', 'Postgres RLS enforcement', 'Row level security policy', '["postgres","rls"]', 'approved', '2026-12-05', ?, ?, ?),
           ('m-draft', ?, 'note', 'Postgres draft hypothesis', 'Unapproved AI draft', '["postgres"]', 'draft', '2026-12-05', ?, ?, ?),
           ('m-rejected', ?, 'note', 'Postgres rejected note', 'Discarded draft', '["postgres"]', 'rejected', '2026-12-05', ?, ?, ?),
           ('m-other-user', ?, 'decision', 'Postgres User B secret', 'Must not leak', '["postgres"]', 'approved', '2026-12-05', ?, ?, ?);`,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        USER_B,
        TS_1,
        TS_1,
        TS_1
      );

      expect(await probeFts5Support(db)).toBe(true);
      await runMigrations(db);
      expect(await isFts5Available(db)).toBe(true);

      // Backfill & isolation: only m-approved returns for USER_A
      const initialHits = await searchApprovedMemoryItems(db, { userId: USER_A, query: 'Postgres' });
      expect(initialHits.map((m) => m.id)).toEqual(['m-approved']);

      // INSERT trigger indexes new approved item immediately
      await db.runAsync(
        `INSERT INTO memory_items (id, user_id, kind, title, body, tags_json, review_status, memory_date, occurred_at, created_at, updated_at)
         VALUES ('m-new', ?, 'learning', 'Exponential backoff retry', 'Wait 2^n seconds', '["sync"]', 'approved', '2026-12-05', ?, ?, ?);`,
        USER_A,
        TS_2,
        TS_2,
        TS_2
      );
      expect(
        (await searchApprovedMemoryItems(db, { userId: USER_A, query: 'backoff' })).map((m) => m.id)
      ).toEqual(['m-new']);

      // UPDATE trigger refreshes title/body and promotes draft -> approved
      await db.runAsync(
        `UPDATE memory_items SET title = 'Exponential backoff v2', review_status = 'approved' WHERE id = 'm-draft';`
      );
      expect(
        (await searchApprovedMemoryItems(db, { userId: USER_A, query: 'backoff' })).map((m) => m.id)
      ).toEqual(['m-draft', 'm-new']);

      // Soft-delete removes item from FTS5 index
      await db.runAsync(
        `UPDATE memory_items SET deleted_at = ? WHERE id = 'm-new';`,
        TS_2
      );
      expect(
        (await searchApprovedMemoryItems(db, { userId: USER_A, query: 'backoff' })).map((m) => m.id)
      ).toEqual(['m-draft']);

      // Hard DELETE removes item from FTS5 index
      await db.runAsync(`DELETE FROM memory_items WHERE id = 'm-draft';`);
      expect(
        await searchApprovedMemoryItems(db, { userId: USER_A, query: 'backoff' })
      ).toHaveLength(0);

      // Malformed / operator-heavy queries never throw
      expect(sanitizeFts5Query('   --- *** "" : ()   ')).toBe('');
      expect(sanitizeFts5Query('Postgres OR NOT "RLS:v2"')).toBe('"Postgres"* "OR"* "NOT"* "RLS"* "v2"*');
      await expect(
        searchApprovedMemoryItems(db, { userId: USER_A, query: 'OR AND NOT "unclosed : -*' })
      ).resolves.toEqual([]);
      await expect(
        searchApprovedMemoryItems(db, { userId: USER_A, query: '---' })
      ).resolves.toEqual([]);
      await expect(
        searchApprovedMemoryItems(db, { userId: USER_A, query: 'Postgres: RLS!' })
      ).resolves.toHaveLength(1);
    });

    test('failed FTS5 probe/init never breaks migration v5 and falls back cleanly to LIKE search', async () => {
      const realDb = createInMemorySqliteExecutor();
      const noFtsDb: DbExecutor = {
        ...realDb,
        execAsync: async (sql: string) => {
          if (/USING\s+fts5/i.test(sql)) {
            throw new Error('no such module: fts5');
          }
          return realDb.execAsync(sql);
        },
      };

      await runMigrations(noFtsDb);

      const versions = await noFtsDb.getAllAsync<{ version: number }>(
        `SELECT version FROM schema_migrations ORDER BY version ASC;`
      );
      expect(versions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5]);
      expect(await isFts5Available(noFtsDb)).toBe(false);

      // Reset cache once to prove sqlite_master fallback check also resolves false safely
      resetFts5AvailabilityCache(noFtsDb);
      expect(await isFts5Available(noFtsDb)).toBe(false);

      // Insert approved, draft, deleted, and cross-user rows — LIKE fallback must enforce all policies
      await noFtsDb.runAsync(
        `INSERT INTO memory_items (id, user_id, kind, title, body, tags_json, review_status, deleted_at, memory_date, occurred_at, created_at, updated_at)
         VALUES
           ('like-ok', ?, 'learning', 'Expo SQLite fallback', 'Indexed LIKE works', '["sqlite"]', 'approved', NULL, '2026-12-05', ?, ?, ?),
           ('like-draft', ?, 'note', 'Expo draft item', 'Should stay hidden', '[]', 'draft', NULL, '2026-12-05', ?, ?, ?),
           ('like-deleted', ?, 'note', 'Expo deleted item', 'Deleted', '[]', 'approved', ?, '2026-12-05', ?, ?, ?),
           ('like-other', ?, 'note', 'Expo Bob item', 'Other user', '[]', 'approved', NULL, '2026-12-05', ?, ?, ?);`,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        USER_A,
        TS_1,
        TS_1,
        TS_1,
        TS_1,
        USER_B,
        TS_1,
        TS_1,
        TS_1
      );

      const results = await searchApprovedMemoryItems(noFtsDb, {
        userId: USER_A,
        query: 'expo',
      });
      expect(results.map((r) => r.id)).toEqual(['like-ok']);
    });
  });
});
