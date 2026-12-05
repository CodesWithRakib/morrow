import type { SyncEntityType, SyncOutboxItem } from '@/domain/entities';

export const SYNC_ENTITY_ORDER: Record<SyncEntityType, number> = {
  profiles: 1,
  projects: 2,
  activities: 3,
  time_sessions: 4,
  daily_notes: 5,
  saved_reports: 6,
  reminders: 7,
};

export const MAX_OUTBOX_ATTEMPTS = 8;

/**
 * Exponential backoff bounded at 300 seconds with deterministic optional jitter.
 */
export function calculateBackoffSeconds(attempts: number, jitterRatio: number = 0): number {
  const safeAttempt = Math.max(0, attempts);
  const base = Math.min(300, Math.pow(2, safeAttempt) * 2);
  return Math.round(base * (1 + Math.max(0, Math.min(0.25, jitterRatio))));
}

export function sortOutboxByDependency(items: SyncOutboxItem[]): SyncOutboxItem[] {
  return [...items].sort((a, b) => {
    const orderDiff = SYNC_ENTITY_ORDER[a.entity_type] - SYNC_ENTITY_ORDER[b.entity_type];
    if (orderDiff !== 0) return orderDiff;
    return a.created_at.localeCompare(b.created_at);
  });
}

export type ConflictDecision = 'apply_remote' | 'skip_identical' | 'preserve_conflict';

/**
 * Determines safe action when pulling a remote record onto local SQLite.
 * Never destroys an unpushed local modification.
 */
export function classifyRemoteMerge(params: {
  hasPendingLocalOutbox: boolean;
  localUpdatedAt: string | null;
  remoteUpdatedAt: string;
  localVersion: number | null;
  remoteVersion: number;
}): ConflictDecision {
  if (!params.hasPendingLocalOutbox) {
    if (
      params.localVersion !== null &&
      params.localVersion === params.remoteVersion &&
      params.localUpdatedAt === params.remoteUpdatedAt
    ) {
      return 'skip_identical';
    }
    return 'apply_remote';
  }

  // Local record has unsynced pending edits
  if (params.localVersion !== null && params.remoteVersion > params.localVersion) {
    return 'preserve_conflict';
  }

  return 'skip_identical';
}
