import { buildUserExportPayload } from '@/infrastructure/export/dataExporter';
import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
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
    const outboxCount = await searchAndSyncRepository.getOutboxCount(userA);
    expect(outboxCount).toBeGreaterThanOrEqual(4);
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
});
