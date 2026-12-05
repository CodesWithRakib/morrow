import { useUiStore } from '@/features/shared/uiStore';
import { buildUserExportPayload } from '@/infrastructure/export/dataExporter';
import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
import { SQLITE_MIGRATIONS } from '@/infrastructure/sqlite/migrations';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  dailyNoteRepository,
  savedReportRepository,
  searchAndSyncRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';
import { createInMemorySqliteExecutor } from '@/testing/nodeSqliteExecutor';

describe('SQLite Persistence & Offline Outbox Integration', () => {
  const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  beforeEach(async () => {
    const exec = createInMemorySqliteExecutor();
    await runMigrations(exec);
    setTestDatabaseExecutor(exec);
    await profileRepository.ensureProfile({
      id: userA,
      displayName: 'User A',
      email: 'a@example.com',
    });
    await profileRepository.ensureProfile({
      id: userB,
      displayName: 'User B',
      email: 'b@example.com',
    });
  });

  afterEach(() => {
    setTestDatabaseExecutor(null);
  });

  test('creates projects, links activities, archives without losing history, and enforces user isolation', async () => {
    const proj = await projectRepository.create(userA, {
      name: 'Client Portal',
      color: 'olive',
    });

    await activityRepository.createQuickNote(userA, {
      title: 'Designed schema',
      projectId: proj.id,
      activityDate: '2026-12-05',
    });

    await projectRepository.archive(userA, proj.id);

    const archivedList = await projectRepository.listWithStats(userA, 'archived');
    expect(archivedList).toHaveLength(1);
    expect(archivedList[0]!.activity_count).toBe(1);

    // User B sees zero projects or activities owned by User A
    expect(await projectRepository.listAll(userB)).toHaveLength(0);
    expect(await activityRepository.listByDate(userB, '2026-12-05')).toHaveLength(0);
  });

  test('persists timer across pause/resume/stop and blocks duplicate active timers', async () => {
    const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
    await timerRepository.startNewTimer(userA, {
      title: 'Deep work refactor',
      nowMs: t0,
    });

    // Duplicate timer blocked
    await expect(
      timerRepository.startNewTimer(userA, {
        title: 'Second concurrent timer',
        nowMs: t0 + 1000,
      })
    ).rejects.toThrow('A timer is already active');

    await timerRepository.pause(userA, t0 + 600_000); // +10m
    await timerRepository.resume(userA, t0 + 1_200_000); // paused 10m
    const saved = await timerRepository.stopAndSave(userA, { nowMs: t0 + 1_800_000 }); // +10m work

    expect(saved.duration_seconds).toBe(1200);
    // Outbox coalesces rapid updates per entity (profile + activity + time_session = 3)
    const outboxCount = await searchAndSyncRepository.getOutboxCount(userA);
    expect(outboxCount).toBe(3);
  });

  test('soft-deletes and restores activities cleanly and exports full user JSON', async () => {
    const { activity } = await activityRepository.createManualEntry(userA, {
      title: 'Code review',
      activityDate: '2026-12-05',
      startedAt: null,
      endedAt: null,
      durationSeconds: 1800,
    });

    await dailyNoteRepository.upsert(userA, {
      noteDate: '2026-12-05',
      wentWell: 'Clean reviews',
      needsAttention: 'Follow up tests',
      generalNote: '',
    });

    await savedReportRepository.save(userA, {
      reportType: 'daily',
      title: 'Daily Report',
      startDate: '2026-12-05',
      endDate: '2026-12-05',
      generatedContent: 'Baseline',
      editedContent: 'Baseline edited',
    });

    await activityRepository.softDelete(userA, activity.id);
    expect(await activityRepository.getById(userA, activity.id)).toBeNull();

    await activityRepository.restoreDeleted(userA, activity.id);
    const restored = await activityRepository.getById(userA, activity.id);
    expect(restored?.total_duration_seconds).toBe(1800);

    const exported = await buildUserExportPayload(userA);
    expect(exported.activities).toHaveLength(1);
    expect(exported.daily_notes).toHaveLength(1);
    expect(exported.saved_reports).toHaveLength(1);
  });

  test('serializes concurrent transactions and prevents duplicate profile/note insert races', async () => {
    const userC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const [p1, p2, proj, note1, note2] = await Promise.all([
      profileRepository.ensureProfile({
        id: userC,
        displayName: 'Concurrent User',
        email: 'c@example.com',
      }),
      profileRepository.ensureProfile({
        id: userC,
        displayName: 'Concurrent User',
        email: 'c@example.com',
      }),
      projectRepository.create(userC, { name: 'Parallel Project', color: 'olive' }),
      dailyNoteRepository.upsert(userC, {
        noteDate: '2026-12-05',
        wentWell: 'First write',
        needsAttention: '',
        generalNote: '',
      }),
      dailyNoteRepository.upsert(userC, {
        noteDate: '2026-12-05',
        wentWell: 'Second write',
        needsAttention: 'Updated',
        generalNote: '',
      }),
    ]);

    expect(p1.id).toBe(userC);
    expect(p2.id).toBe(userC);
    expect(proj.name).toBe('Parallel Project');
    expect(note1.note_date).toBe('2026-12-05');
    expect(note2.note_date).toBe('2026-12-05');
    expect(note2.went_well).toBe('Second write');
  });

  test('isolates recent_searches per user, protects non-empty projects from deletion, and preserves timer sessions when editing title', async () => {
    await searchAndSyncRepository.saveRecentSearch(userA, 'API');
    await searchAndSyncRepository.saveRecentSearch(userB, 'API');
    await searchAndSyncRepository.clearRecentSearches(userB);

    expect(await searchAndSyncRepository.getRecentSearches(userA)).toEqual(['API']);
    expect(await searchAndSyncRepository.getRecentSearches(userB)).toEqual([]);

    const emptyProj = await projectRepository.create(userA, { name: 'Empty', color: 'clay' });
    await projectRepository.deleteIfEmpty(userA, emptyProj.id);
    expect(await projectRepository.getById(userA, emptyProj.id)).toBeNull();

    const activeProj = await projectRepository.create(userA, { name: 'HasWork', color: 'olive' });
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    await timerRepository.startNewTimer(userA, {
      title: 'Original title',
      projectId: activeProj.id,
      nowMs: t0,
    });
    const stopped = await timerRepository.stopAndSave(userA, { nowMs: t0 + 90_000 });
    await expect(projectRepository.deleteIfEmpty(userA, activeProj.id)).rejects.toThrow(
      'must be archived'
    );

    await activityRepository.updateActivity(userA, stopped.activity_id, 2, {
      title: 'Renamed title',
      projectId: activeProj.id,
      activityDate: '2026-12-05',
      status: 'completed',
      description: 'Updated description',
      overrideDurationMinutes: undefined,
    });

    const reloaded = await activityRepository.getById(userA, stopped.activity_id);
    expect(reloaded?.title).toBe('Renamed title');
    expect(reloaded?.total_duration_seconds).toBe(90);
    expect(reloaded?.sessions[0]?.started_at).not.toBeNull();

    useUiStore.getState().updateCaptureDraft({ title: 'User A secret draft' });
    useUiStore.getState().resetOnSignOut();
    expect(useUiStore.getState().captureDraft.title).toBe('');
  });

  test('enforces v3 performance indexes, coalesces outbox edits per entity, and supports scoped search/range queries', async () => {
    const proj = await projectRepository.create(userA, { name: 'Roadmap', color: 'olive' });
    await activityRepository.createQuickNote(userA, {
      title: 'Completed item',
      projectId: proj.id,
      activityDate: '2026-12-04',
      status: 'completed',
    });
    await activityRepository.createQuickNote(userA, {
      title: 'Open thread item',
      projectId: proj.id,
      activityDate: '2026-12-05',
      status: 'in_progress',
    });

    const inProgress = await activityRepository.listTimeline(userA, { status: 'in_progress' });
    expect(inProgress).toHaveLength(1);
    expect(inProgress[0]!.title).toBe('Open thread item');

    const day5 = await activityRepository.listRangeRaw(userA, '2026-12-05', '2026-12-05');
    expect(day5.activities).toHaveLength(1);
    expect(day5.activities[0]!.title).toBe('Open thread item');

    // Coalescing: 3 rapid note saves on same date create only 1 pending outbox mutation for that note
    const beforeOutbox = await searchAndSyncRepository.getOutboxCount(userA);
    await dailyNoteRepository.upsert(userA, {
      noteDate: '2026-12-05',
      wentWell: 'Draft 1',
      needsAttention: '',
      generalNote: '',
    });
    await dailyNoteRepository.upsert(userA, {
      noteDate: '2026-12-05',
      wentWell: 'Draft 2',
      needsAttention: 'Follow up QA',
      generalNote: '',
    });
    await dailyNoteRepository.upsert(userA, {
      noteDate: '2026-12-05',
      wentWell: 'Final reflection win',
      needsAttention: 'Follow up QA',
      generalNote: '',
    });
    const afterOutbox = await searchAndSyncRepository.getOutboxCount(userA);
    expect(afterOutbox).toBe(beforeOutbox + 1);

    const noteMatches = await dailyNoteRepository.search(userA, 'reflection win');
    expect(noteMatches).toHaveLength(1);
    expect(await dailyNoteRepository.search(userB, 'reflection win')).toHaveLength(0);

    await savedReportRepository.save(userA, {
      reportType: 'daily',
      title: 'Client Milestone Summary',
      startDate: '2026-12-05',
      endDate: '2026-12-05',
      generatedContent: 'Baseline text',
      editedContent: 'Delivered milestone summary',
    });
    expect(await savedReportRepository.search(userA, 'milestone')).toHaveLength(1);
    expect(await savedReportRepository.search(userB, 'milestone')).toHaveLength(0);
  });

  test('upgrades existing v2 databases to v3 without losing data and enforces PRAGMA foreign_keys = ON', async () => {
    const v2Exec = createInMemorySqliteExecutor();
    await v2Exec.execAsync(
      `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL);`
    );

    // Apply only v1 and v2 migrations to simulate an existing APK install
    for (const mig of SQLITE_MIGRATIONS.filter((m) => m.version <= 2)) {
      await v2Exec.withTransactionAsync(async () => {
        for (const stmt of mig.statements) {
          await v2Exec.execAsync(stmt);
        }
        await v2Exec.runAsync(
          `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);`,
          mig.version,
          mig.name,
          '2026-12-01T00:00:00.000Z'
        );
      });
    }

    setTestDatabaseExecutor(v2Exec);
    await profileRepository.ensureProfile({
      id: userA,
      displayName: 'Existing APK User',
      email: 'existing@example.com',
    });
    const proj = await projectRepository.create(userA, { name: 'Pre-Upgrade Project', color: 'olive' });
    await activityRepository.createQuickNote(userA, {
      title: 'Pre-upgrade work item',
      projectId: proj.id,
      activityDate: '2026-12-04',
    });

    // Now run full migrations (upgrades v2 -> latest)
    await runMigrations(v2Exec);

    const appliedVersions = await v2Exec.getAllAsync<{ version: number }>(
      `SELECT version FROM schema_migrations ORDER BY version ASC;`
    );
    expect(appliedVersions.map((r) => r.version)).toEqual(
      SQLITE_MIGRATIONS.map((m) => m.version)
    );

    const indexes = await v2Exec.getAllAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%';`
    );
    const indexNames = new Set(indexes.map((i) => i.name));
    expect(indexNames.has('idx_activities_user_active_date')).toBe(true);
    expect(indexNames.has('idx_time_sessions_user_status')).toBe(true);
    expect(indexNames.has('idx_daily_notes_user_active')).toBe(true);
    expect(indexNames.has('idx_saved_reports_user_active')).toBe(true);
    expect(indexNames.has('idx_sync_conflicts_user_unresolved')).toBe(true);

    // Existing rows intact after upgrade
    const restoredAct = await activityRepository.listByDate(userA, '2026-12-04');
    expect(restoredAct).toHaveLength(1);
    expect(restoredAct[0]!.title).toBe('Pre-upgrade work item');

    // Foreign keys enforced after runMigrations
    const fkRow = await v2Exec.getFirstAsync<{ foreign_keys: number }>(`PRAGMA foreign_keys;`);
    expect(fkRow?.foreign_keys).toBe(1);
  });
});
