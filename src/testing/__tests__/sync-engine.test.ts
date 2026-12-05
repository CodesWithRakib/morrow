import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  searchAndSyncRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { syncEngine } from '@/infrastructure/sync/syncEngine';
import { createInMemorySqliteExecutor } from '@/testing/nodeSqliteExecutor';

const mockUpsert = jest.fn();
const mockGetSession = jest.fn();
const mockFrom = jest.fn();

jest.mock('@/infrastructure/supabase/client', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  getSupabaseClient: jest.fn(() => ({
    auth: { getSession: mockGetSession },
    from: mockFrom,
  })),
}));

describe('Sync Engine Outbox & Conflict Integration', () => {
  const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  beforeEach(async () => {
    jest.clearAllMocks();
    const exec = createInMemorySqliteExecutor();
    await runMigrations(exec);
    setTestDatabaseExecutor(exec);
    await profileRepository.ensureProfile({
      id: userId,
      displayName: 'Sync Tester',
      email: 'sync@example.com',
    });

    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: userId } } },
    });
    mockUpsert.mockResolvedValue({ error: null });
    mockFrom.mockImplementation(() => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    }));
  });

  afterEach(() => {
    setTestDatabaseExecutor(null);
  });

  test('drains pending outbox items cleanly in dependency order and clears queue', async () => {
    await projectRepository.create(userId, { name: 'Alpha', color: 'olive' });
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBeGreaterThanOrEqual(2);

    const res = await syncEngine.syncNow(userId);
    expect(res.status).toBe('synced');
    expect(res.pushedCount).toBeGreaterThanOrEqual(2);
    expect(res.pendingCount).toBe(0);
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBe(0);
  });

  test('retains outbox items with backoff when remote upsert fails transiently', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'Temporary 503' } });

    const res = await syncEngine.syncNow(userId);
    expect(res.pushedCount).toBe(0);
    expect(res.pendingCount).toBeGreaterThanOrEqual(1);
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBeGreaterThanOrEqual(1);
  });

  test('preserves conflict instead of overwriting pending local edit when server has newer version', async () => {
    const proj = await projectRepository.create(userId, { name: 'Local Title', color: 'clay' });

    // Simulate profile push succeeding while project push fails transiently, leaving project pending
    mockUpsert.mockImplementation(async (payload: { id: string }) => {
      if (payload.id === proj.id) {
        return { error: { message: 'Network hiccup' } };
      }
      return { error: null };
    });

    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => {
              if (table === 'projects') {
                return {
                  data: [
                    {
                      ...proj,
                      name: 'Server Edited Title',
                      version: 2,
                      updated_at: '2099-01-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                };
              }
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }));

    const res = await syncEngine.syncNow(userId);
    expect(res.conflictCount).toBe(1);

    const conflicts = await searchAndSyncRepository.listConflicts(userId);
    expect(conflicts).toHaveLength(1);
    expect(JSON.parse(conflicts[0]!.local_payload_json).name).toBe('Local Title');
    expect(JSON.parse(conflicts[0]!.server_payload_json).name).toBe('Server Edited Title');

    // Resolve using local choice
    await syncEngine.resolveConflict(userId, conflicts[0]!, 'keep_local');
    expect(await searchAndSyncRepository.listConflicts(userId)).toHaveLength(0);
  });

  test('deduplicates repeated conflict detection and preserves child time_sessions when remote activity updates', async () => {
    const { activity, session } = await activityRepository.createManualEntry(userId, {
      title: 'Initial Synced Task',
      activityDate: '2026-12-05',
      startedAt: '2026-12-05T09:00:00.000Z',
      endedAt: '2026-12-05T10:00:00.000Z',
      durationSeconds: 3600,
    });

    // Initial sync drains outbox cleanly
    await syncEngine.syncNow(userId);
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBe(0);

    // Pull remote update to activity (version 2) -> ON CONFLICT DO UPDATE must NOT cascade-delete session
    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => {
              if (table === 'activities') {
                return {
                  data: [
                    {
                      ...activity,
                      title: 'Remote Updated Title',
                      version: 2,
                      updated_at: '2099-01-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                };
              }
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }));

    const pullRes = await syncEngine.syncNow(userId);
    expect(pullRes.pulledCount).toBe(1);

    const hydrated = await activityRepository.getById(userId, activity.id);
    expect(hydrated?.title).toBe('Remote Updated Title');
    expect(hydrated?.sessions).toHaveLength(1);
    expect(hydrated?.sessions[0]?.id).toBe(session.id);

    // Now test conflict deduplication across two consecutive sync attempts
    await activityRepository.updateActivity(userId, activity.id, 2, {
      title: 'Local Conflict Title',
      projectId: null,
      activityDate: '2026-12-05',
      status: 'completed',
      description: '',
    });

    mockUpsert.mockResolvedValue({ error: { message: 'Temporary push block' } });
    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => {
              if (table === 'activities') {
                return {
                  data: [
                    {
                      ...activity,
                      title: 'Remote Conflict v4',
                      version: 4,
                      updated_at: '2099-02-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                };
              }
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }));

    await syncEngine.syncNow(userId);
    await syncEngine.syncNow(userId);
    const conflicts = await searchAndSyncRepository.listConflicts(userId);
    expect(conflicts).toHaveLength(1);
  });

  test('short-circuits outbox push on transport failure without burning child attempts and returns changedEntities on pull', async () => {
    const proj = await projectRepository.create(userId, { name: 'Resilient Proj', color: 'olive' });
    await activityRepository.createQuickNote(userId, {
      title: 'Child Activity',
      projectId: proj.id,
      activityDate: '2026-12-05',
    });

    mockUpsert.mockResolvedValue({ error: { message: 'Network request failed' } });
    const offlineRes = await syncEngine.syncNow(userId);
    expect(offlineRes.status).toBe('offline');
    // Fails fast on first transport error rather than hammering every remaining outbox row
    expect(mockUpsert).toHaveBeenCalledTimes(1);

    // Recover and pull a remote update
    mockUpsert.mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => {
              if (table === 'projects') {
                return {
                  data: [
                    {
                      ...proj,
                      name: 'Synced Remote Proj',
                      version: 2,
                      updated_at: '2099-03-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                };
              }
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }));

    const syncedRes = await syncEngine.syncNow(userId);
    expect(syncedRes.status).toBe('synced');
    expect(syncedRes.pulledCount).toBe(1);
    expect(syncedRes.changedEntities).toContain('projects');
  });

  test('never deletes a coalesced newer outbox mutation while an older upsert is in flight', async () => {
    const act = await activityRepository.createQuickNote(userId, {
      title: 'Version 1',
      activityDate: '2026-12-05',
    });
    // Flush profile first so only activity upsert hits mockUpsert
    await syncEngine.syncNow(userId);
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBe(0);

    await activityRepository.updateActivity(userId, act.id, 1, {
      title: 'Version 2',
      projectId: null,
      activityDate: '2026-12-05',
      status: 'completed',
      description: '',
    });

    let resolveInFlight!: (v: { error: null }) => void;
    const pushedTitles: string[] = [];
    let firstCall = true;
    mockUpsert.mockImplementation((payload: { title?: string }) => {
      if (payload.title) pushedTitles.push(payload.title);
      if (firstCall) {
        firstCall = false;
        return new Promise((res) => {
          resolveInFlight = res;
        });
      }
      return Promise.resolve({ error: null });
    });

    const syncPromise = syncEngine.syncNow(userId);

    // Wait microtask turn until syncEngine is awaiting mockUpsert for 'Version 2'
    await new Promise((r) => setTimeout(r, 20));

    // Concurrent local edit coalesces the pending row to 'Version 3' with a fresh idempotency_key
    await activityRepository.updateActivity(userId, act.id, 2, {
      title: 'Version 3',
      projectId: null,
      activityDate: '2026-12-05',
      status: 'completed',
      description: '',
    });

    resolveInFlight({ error: null });
    const firstSyncRes = await syncPromise;

    // 'Version 3' must still remain queued because its idempotency_key changed
    expect(firstSyncRes.pendingCount).toBe(1);
    expect(await searchAndSyncRepository.getOutboxCount(userId)).toBe(1);

    const secondSyncRes = await syncEngine.syncNow(userId);
    expect(secondSyncRes.pendingCount).toBe(0);
    expect(pushedTitles).toEqual(['Version 2', 'Version 3']);
  });

  test('does not advance sync_metadata cursor when any remote pull table errors', async () => {
    await syncEngine.syncNow(userId);

    mockFrom.mockImplementation((table: string) => ({
      upsert: mockUpsert,
      select: () => ({
        eq: () => ({
          gt: () => ({
            order: async () => {
              if (table === 'activities') {
                return { data: null, error: { message: 'Remote pull 500' } };
              }
              return { data: [], error: null };
            },
          }),
        }),
      }),
    }));

    const failedPull = await syncEngine.syncNow(userId);
    expect(failedPull.status).toBe('error');
    expect(failedPull.message).toContain('activities');
  });
});
