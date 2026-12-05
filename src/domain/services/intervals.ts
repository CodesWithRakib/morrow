import type { TimeSession } from '@/domain/entities';

export interface TimeInterval {
  startMs: number;
  endMs: number;
}

/**
 * Merges overlapping or touching [startMs, endMs] intervals and returns
 * the union sorted chronologically. Never double-counts overlapping spans.
 */
export function mergeTimeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const valid = intervals
    .filter((i) => Number.isFinite(i.startMs) && Number.isFinite(i.endMs) && i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length === 0) return [];

  const merged: TimeInterval[] = [{ ...valid[0]! }];
  for (let idx = 1; idx < valid.length; idx += 1) {
    const current = valid[idx]!;
    const last = merged[merged.length - 1]!;
    if (current.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, current.endMs);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

/**
 * Computes total tracked seconds across completed sessions without double-counting
 * overlapping timestamped windows.
 * - Timestamped completed sessions: merged via interval union (and capped to session.duration_seconds
 *   if paused time was subtracted inside the span).
 * - Duration-only manual sessions (started_at === null): summed directly.
 */
export function calculateNonOverlappingTrackedSeconds(sessions: TimeSession[]): {
  totalSeconds: number;
  timerSeconds: number;
  manualSeconds: number;
  hadOverlap: boolean;
} {
  const completed = sessions.filter(
    (s) => !s.deleted_at && s.status === 'completed' && s.duration_seconds > 0
  );

  let timerRaw = 0;
  let manualRaw = 0;
  const intervals: TimeInterval[] = [];
  let rawIntervalSumSeconds = 0;
  let durationOnlySeconds = 0;

  for (const s of completed) {
    if (s.source === 'timer') {
      timerRaw += s.duration_seconds;
    } else {
      manualRaw += s.duration_seconds;
    }

    if (s.started_at && s.ended_at) {
      const startMs = Date.parse(s.started_at);
      const endMs = Date.parse(s.ended_at);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        // Subtract paused gap proportionally by clamping effective span if session had pauses
        const effectiveEndMs = Math.min(endMs, startMs + s.duration_seconds * 1000);
        if (effectiveEndMs > startMs) {
          intervals.push({ startMs, endMs: effectiveEndMs });
          rawIntervalSumSeconds += Math.round((effectiveEndMs - startMs) / 1000);
          continue;
        }
      }
    }

    durationOnlySeconds += s.duration_seconds;
  }

  const merged = mergeTimeIntervals(intervals);
  const mergedSeconds = merged.reduce(
    (sum, item) => sum + Math.round((item.endMs - item.startMs) / 1000),
    0
  );

  const hadOverlap = mergedSeconds < rawIntervalSumSeconds;
  const totalSeconds = Math.max(0, mergedSeconds + durationOnlySeconds);

  // If overlapping occurred between timer & manual, scale proportions transparently or keep raw attribution
  return {
    totalSeconds,
    timerSeconds: timerRaw,
    manualSeconds: manualRaw,
    hadOverlap,
  };
}

export interface SessionOverlapConflict {
  sessionId: string;
  activityId: string;
  startedAt: string;
  endedAt: string;
}

/**
 * Checks whether a candidate [startIso, endIso] range overlaps any existing
 * completed/active timestamped session (excluding optional ignoreSessionId).
 */
export function findOverlappingSessions(
  candidateStartIso: string,
  candidateEndIso: string,
  existingSessions: TimeSession[],
  ignoreSessionId?: string
): SessionOverlapConflict[] {
  const cStart = Date.parse(candidateStartIso);
  const cEnd = Date.parse(candidateEndIso);
  if (!Number.isFinite(cStart) || !Number.isFinite(cEnd) || cEnd <= cStart) {
    return [];
  }

  const conflicts: SessionOverlapConflict[] = [];
  for (const s of existingSessions) {
    if (s.deleted_at || s.status === 'discarded') continue;
    if (ignoreSessionId && s.id === ignoreSessionId) continue;
    if (!s.started_at) continue;

    const sStart = Date.parse(s.started_at);
    const sEnd = s.ended_at ? Date.parse(s.ended_at) : Date.now();
    if (!Number.isFinite(sStart) || !Number.isFinite(sEnd)) continue;

    if (cStart < sEnd && sStart < cEnd) {
      conflicts.push({
        sessionId: s.id,
        activityId: s.activity_id,
        startedAt: s.started_at,
        endedAt: s.ended_at ?? new Date(sEnd).toISOString(),
      });
    }
  }
  return conflicts;
}
