import type { TimeSession } from '@/domain/entities';
import {
  calculateNonOverlappingTrackedSeconds,
  findOverlappingSessions,
  mergeTimeIntervals,
} from '@/domain/services/intervals';

function makeSession(overrides: Partial<TimeSession>): TimeSession {
  return {
    id: 's-1',
    user_id: 'u-1',
    activity_id: 'a-1',
    source: 'manual',
    status: 'completed',
    started_at: '2026-12-05T09:00:00.000Z',
    ended_at: '2026-12-05T10:00:00.000Z',
    paused_at: null,
    accumulated_paused_seconds: 0,
    duration_seconds: 3600,
    clock_anomaly: false,
    version: 1,
    created_at: '2026-12-05T09:00:00.000Z',
    updated_at: '2026-12-05T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('Interval Union & Overlap Protection', () => {
  test('merges overlapping intervals without double-counting', () => {
    const merged = mergeTimeIntervals([
      { startMs: 1000, endMs: 5000 },
      { startMs: 3000, endMs: 7000 },
      { startMs: 8000, endMs: 9000 },
    ]);

    expect(merged).toEqual([
      { startMs: 1000, endMs: 7000 },
      { startMs: 8000, endMs: 9000 },
    ]);
  });

  test('never double-counts overlapping timer and manual sessions', () => {
    const s1 = makeSession({
      id: 's1',
      source: 'timer',
      started_at: '2026-12-05T09:00:00.000Z',
      ended_at: '2026-12-05T10:00:00.000Z',
      duration_seconds: 3600,
    });
    const s2 = makeSession({
      id: 's2',
      source: 'manual',
      started_at: '2026-12-05T09:30:00.000Z',
      ended_at: '2026-12-05T10:30:00.000Z',
      duration_seconds: 3600,
    });

    const stats = calculateNonOverlappingTrackedSeconds([s1, s2]);
    // 09:00 -> 10:30 is 90 minutes (5400s), not 7200s
    expect(stats.totalSeconds).toBe(5400);
    expect(stats.hadOverlap).toBe(true);
  });

  test('detects overlapping sessions for manual time entry conflict alerts', () => {
    const existing = [
      makeSession({
        id: 'existing-1',
        started_at: '2026-12-05T10:00:00.000Z',
        ended_at: '2026-12-05T11:00:00.000Z',
      }),
    ];

    const conflicts = findOverlappingSessions(
      '2026-12-05T10:30:00.000Z',
      '2026-12-05T11:30:00.000Z',
      existing
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.sessionId).toBe('existing-1');

    const nonConflicts = findOverlappingSessions(
      '2026-12-05T11:00:00.000Z',
      '2026-12-05T12:00:00.000Z',
      existing
    );
    expect(nonConflicts).toHaveLength(0);
  });
});
