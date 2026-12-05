import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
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
});
