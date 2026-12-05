import type { SyncOutboxItem } from '@/domain/entities';
import {
  calculateBackoffSeconds,
  classifyRemoteMerge,
  sortOutboxByDependency,
} from '@/domain/services/syncPolicy';

describe('Offline Sync Policy', () => {
  test('orders outbox mutations respecting foreign key dependencies', () => {
    const base: Omit<SyncOutboxItem, 'id' | 'entity_type'> = {
      user_id: 'u1',
      entity_id: 'e1',
      operation: 'upsert',
      payload_json: '{}',
      idempotency_key: 'k1',
      attempts: 0,
      next_retry_at: '2026-12-05T00:00:00Z',
      status: 'pending',
      last_error: null,
      created_at: '2026-12-05T00:00:00Z',
    };

    const sorted = sortOutboxByDependency([
      { ...base, id: '4', entity_type: 'time_sessions' },
      { ...base, id: '3', entity_type: 'activities' },
      { ...base, id: '1', entity_type: 'profiles' },
      { ...base, id: '2', entity_type: 'projects' },
    ]);

    expect(sorted.map((i) => i.entity_type)).toEqual([
      'profiles',
      'projects',
      'activities',
      'time_sessions',
    ]);
  });

  test('computes bounded exponential backoff', () => {
    expect(calculateBackoffSeconds(0)).toBe(2);
    expect(calculateBackoffSeconds(1)).toBe(4);
    expect(calculateBackoffSeconds(3)).toBe(16);
    expect(calculateBackoffSeconds(20)).toBe(300);
  });

  test('preserves conflicts when unpushed local edits collide with newer server version', () => {
    const decision = classifyRemoteMerge({
      hasPendingLocalOutbox: true,
      localUpdatedAt: '2026-12-05T10:00:00Z',
      remoteUpdatedAt: '2026-12-05T10:05:00Z',
      localVersion: 2,
      remoteVersion: 3,
    });
    expect(decision).toBe('preserve_conflict');

    const safeApply = classifyRemoteMerge({
      hasPendingLocalOutbox: false,
      localUpdatedAt: '2026-12-05T10:00:00Z',
      remoteUpdatedAt: '2026-12-05T10:05:00Z',
      localVersion: 2,
      remoteVersion: 3,
    });
    expect(safeApply).toBe('apply_remote');
  });
});
