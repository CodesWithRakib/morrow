import { act, render } from '@testing-library/react-native';
import React from 'react';
import { Text, View } from 'react-native';
import { ThemeProvider } from '@/design-system/theme/ThemeProvider';
import { startTimerSession } from '@/domain/services/timerEngine';
import { ActiveTimerLiveClock } from '@/features/timer/ActiveTimerTicker';
import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { dailyNoteRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { syncEngine } from '@/infrastructure/sync/syncEngine';
import { createInMemorySqliteExecutor } from '@/testing/nodeSqliteExecutor';

const mockUpsert = jest.fn().mockResolvedValue({ error: null });
const mockGetSession = jest.fn();
const mockFrom = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useEffect(() => cb(), [cb]);
  },
}));

jest.mock('@/infrastructure/supabase/client', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  getSupabaseClient: jest.fn(() => ({
    auth: { getSession: mockGetSession },
    from: mockFrom,
  })),
}));

describe('Reproducible Performance Benchmarks (Local Node SQLite + RNTL)', () => {
  const userId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  afterEach(() => {
    jest.useRealTimers();
    setTestDatabaseExecutor(null);
  });

  test('measures SQLite queries and transactional sync across 500 activities + 500 sessions', async () => {
    const exec = createInMemorySqliteExecutor();
    await runMigrations(exec);
    setTestDatabaseExecutor(exec);

    await profileRepository.ensureProfile({
      id: userId,
      displayName: 'Benchmark User',
      email: 'bench@example.com',
    });

    const p1 = await projectRepository.create(userId, { name: 'Bench Alpha', color: 'olive' });
    const p2 = await projectRepository.create(userId, { name: 'Bench Beta', color: 'clay' });
    const projIds = [p1.id, p2.id];

    // Seed 500 activities + 500 time_sessions inside one transaction (spanning 50 dates)
    const tSeedStart = performance.now();
    await exec.withTransactionAsync(async () => {
      for (let i = 0; i < 500; i += 1) {
        const dayOffset = i % 50;
        const dateStr = `2026-11-${String((dayOffset % 28) + 1).padStart(2, '0')}`;
        const actId = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        const sessId = `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        const ts = `2026-11-${String((dayOffset % 28) + 1).padStart(2, '0')}T10:${String(i % 60).padStart(2, '0')}:00.000Z`;
        const title = i % 10 === 0 ? `Benchmark optimization task ${i}` : `Work item ${i}`;
        await exec.runAsync(
          `INSERT INTO activities (
            id, user_id, project_id, title, description, activity_date, status, source,
            version, created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, ?, '', ?, 'completed', 'manual', 1, ?, ?, NULL);`,
          actId,
          userId,
          projIds[i % 2]!,
          title,
          dateStr,
          ts,
          ts
        );
        await exec.runAsync(
          `INSERT INTO time_sessions (
            id, user_id, activity_id, source, status, started_at, ended_at, paused_at,
            accumulated_paused_seconds, duration_seconds, clock_anomaly, version,
            created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, 'manual', 'completed', NULL, NULL, NULL, 0, 1800, 0, 1, ?, ?, NULL);`,
          sessId,
          userId,
          actId,
          ts,
          ts
        );
      }
    });
    const seedMs = performance.now() - tSeedStart;

    const tListByDateStart = performance.now();
    const dayItems = await activityRepository.listByDate(userId, '2026-11-05');
    const listByDateMs = performance.now() - tListByDateStart;

    const tJournalStart = performance.now();
    const journalPage = await activityRepository.listTimeline(userId, { limit: 30, offset: 0 });
    const journalMs = performance.now() - tJournalStart;

    const tSearchStart = performance.now();
    const searchItems = await activityRepository.listTimeline(userId, {
      search: 'benchmark optimization',
      limit: 100,
    });
    const searchMs = performance.now() - tSearchStart;

    const tRangeRawStart = performance.now();
    const rangeRaw = await activityRepository.listRangeRaw(userId, '2026-11-05', '2026-11-05');
    const rangeRawMs = performance.now() - tRangeRawStart;

    const tAllRawStart = performance.now();
    const allRaw = await activityRepository.listAllRaw(userId);
    const allRawMs = performance.now() - tAllRawStart;

    await dailyNoteRepository.upsert(userId, {
      noteDate: '2026-11-05',
      wentWell: 'Indexed queries ran smoothly',
      needsAttention: '',
      generalNote: '',
    });
    const tNoteSearchStart = performance.now();
    const noteSearch = await dailyNoteRepository.search(userId, 'indexed queries');
    const noteSearchMs = performance.now() - tNoteSearchStart;

    // Benchmark batched transactional sync pulling 150 remote projects
    const remoteProjects = Array.from({ length: 150 }, (_, idx) => ({
      id: `20000000-0000-4000-8000-${String(idx).padStart(12, '0')}`,
      user_id: userId,
      name: `Remote Project ${idx}`,
      description: '',
      project_type: 'client',
      color: 'olive',
      status: 'active',
      archived_at: null,
      version: 1,
      created_at: '2026-12-05T10:00:00.000Z',
      updated_at: '2026-12-05T10:00:00.000Z',
      deleted_at: null,
    }));

    mockGetSession.mockResolvedValue({ data: { session: { user: { id: userId } } } });
    mockUpsert.mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => ({
              data: table === 'projects' ? remoteProjects : [],
              error: null,
            }),
          }),
        }),
      }),
    }));

    const tSyncStart = performance.now();
    const syncRes = await syncEngine.syncNow(userId);
    const syncMs = performance.now() - tSyncStart;

    expect(dayItems.length).toBeGreaterThan(0);
    expect(journalPage).toHaveLength(30);
    expect(searchItems).toHaveLength(50);
    expect(rangeRaw.activities.length).toBe(dayItems.length);
    expect(allRaw.activities).toHaveLength(500);
    expect(noteSearch).toHaveLength(1);
    expect(syncRes.pulledCount).toBe(150);

    console.info(
      `[BENCHMARK] seed(500a+500s)=${seedMs.toFixed(1)}ms | listByDate=${listByDateMs.toFixed(1)}ms | journal30=${journalMs.toFixed(1)}ms | search100=${searchMs.toFixed(1)}ms | listRangeRaw=${rangeRawMs.toFixed(1)}ms vs listAllRaw=${allRawMs.toFixed(1)}ms | noteSearch=${noteSearchMs.toFixed(1)}ms | syncPull150Tx=${syncMs.toFixed(1)}ms`
    );
  });

  test('isolates 1s timer ticks inside ActiveTimerLiveClock without re-rendering parent container', async () => {
    jest.useFakeTimers();
    const baseMs = Date.UTC(2026, 11, 5, 10, 0, 0);
    jest.setSystemTime(baseMs);

    const session = startTimerSession({
      userId,
      activityId: '00000000-0000-4000-8000-000000000001',
      nowMs: baseMs,
    });

    let parentRenders = 0;
    function ParentHost() {
      parentRenders += 1;
      return (
        <ThemeProvider preference="light" onChangePreference={() => undefined}>
          <View>
            <Text>Static Header</Text>
            <ActiveTimerLiveClock session={session} size="compact" />
          </View>
        </ThemeProvider>
      );
    }

    const { getByText } = await render(<ParentHost />);
    expect(getByText('00:00:00')).toBeTruthy();
    expect(parentRenders).toBe(1);

    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });

    expect(getByText('00:00:10')).toBeTruthy();
    // Parent screen rendered once total across 10 simulated timer seconds
    expect(parentRenders).toBe(1);
  });
});
