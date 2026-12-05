import type { TimeSession } from '@/domain/entities';
import { AppError } from '@/shared/types/errors';
import { generateUuid } from '@/shared/utils/uuid';

export const ABANDONED_TIMER_THRESHOLD_SECONDS = 12 * 3600; // 12 hours

export interface TimerStartInput {
  userId: string;
  activityId: string;
  nowMs?: number;
  existingActiveSession?: TimeSession | null;
}

export interface ElapsedComputation {
  elapsedSeconds: number;
  clockAnomaly: boolean;
}

/**
 * Pure timestamp-based elapsed calculator.
 * Never accumulates ticks; always computes from persisted timestamps.
 */
export function computeSessionElapsed(
  session: TimeSession,
  nowMs: number = Date.now(),
  lastKnownElapsedSeconds: number = 0
): ElapsedComputation {
  if (session.status === 'completed' || session.status === 'discarded') {
    return {
      elapsedSeconds: Math.max(0, session.duration_seconds),
      clockAnomaly: session.clock_anomaly,
    };
  }

  if (!session.started_at) {
    return { elapsedSeconds: 0, clockAnomaly: session.clock_anomaly };
  }

  const startMs = Date.parse(session.started_at);
  if (!Number.isFinite(startMs)) {
    return { elapsedSeconds: Math.max(0, lastKnownElapsedSeconds), clockAnomaly: true };
  }

  const pausedSeconds = Math.max(0, session.accumulated_paused_seconds);

  if (session.status === 'paused' && session.paused_at) {
    const pausedAtMs = Date.parse(session.paused_at);
    if (!Number.isFinite(pausedAtMs) || pausedAtMs < startMs) {
      return {
        elapsedSeconds: Math.max(0, lastKnownElapsedSeconds),
        clockAnomaly: true,
      };
    }
    const raw = Math.floor((pausedAtMs - startMs) / 1000) - pausedSeconds;
    return {
      elapsedSeconds: Math.max(0, raw),
      clockAnomaly: session.clock_anomaly,
    };
  }

  // Running state
  if (nowMs < startMs) {
    // Device clock moved backward before started_at
    return {
      elapsedSeconds: Math.max(0, lastKnownElapsedSeconds),
      clockAnomaly: true,
    };
  }

  const raw = Math.floor((nowMs - startMs) / 1000) - pausedSeconds;
  if (raw < lastKnownElapsedSeconds) {
    // Backward clock jump detected during active session
    return {
      elapsedSeconds: lastKnownElapsedSeconds,
      clockAnomaly: true,
    };
  }

  return {
    elapsedSeconds: Math.max(0, raw),
    clockAnomaly: session.clock_anomaly,
  };
}

export function startTimerSession(input: TimerStartInput): TimeSession {
  if (
    input.existingActiveSession &&
    !input.existingActiveSession.deleted_at &&
    (input.existingActiveSession.status === 'running' ||
      input.existingActiveSession.status === 'paused')
  ) {
    throw new AppError(
      'ACTIVE_TIMER_EXISTS',
      'A timer is already active. Pause or stop the current timer before starting another.',
      { activeSessionId: input.existingActiveSession.id }
    );
  }

  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  return {
    id: generateUuid(),
    user_id: input.userId,
    activity_id: input.activityId,
    source: 'timer',
    status: 'running',
    started_at: nowIso,
    ended_at: null,
    paused_at: null,
    accumulated_paused_seconds: 0,
    duration_seconds: 0,
    clock_anomaly: false,
    version: 1,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: null,
  };
}

export function pauseTimerSession(
  session: TimeSession,
  nowMs: number = Date.now(),
  lastKnownElapsedSeconds: number = 0
): TimeSession {
  if (session.status !== 'running') {
    return session;
  }

  const { clockAnomaly } = computeSessionElapsed(session, nowMs, lastKnownElapsedSeconds);
  const nowIso = new Date(nowMs).toISOString();
  return {
    ...session,
    status: 'paused',
    paused_at: nowIso,
    clock_anomaly: session.clock_anomaly || clockAnomaly,
    version: session.version + 1,
    updated_at: nowIso,
  };
}

export function resumeTimerSession(
  session: TimeSession,
  nowMs: number = Date.now()
): TimeSession {
  if (session.status !== 'paused' || !session.paused_at) {
    return session;
  }

  const pausedAtMs = Date.parse(session.paused_at);
  const pauseDeltaSeconds =
    Number.isFinite(pausedAtMs) && nowMs >= pausedAtMs
      ? Math.floor((nowMs - pausedAtMs) / 1000)
      : 0;
  const clockAnomaly = session.clock_anomaly || (Number.isFinite(pausedAtMs) && nowMs < pausedAtMs);
  const nowIso = new Date(nowMs).toISOString();

  return {
    ...session,
    status: 'running',
    paused_at: null,
    accumulated_paused_seconds: session.accumulated_paused_seconds + Math.max(0, pauseDeltaSeconds),
    clock_anomaly: clockAnomaly,
    version: session.version + 1,
    updated_at: nowIso,
  };
}

export function stopTimerSession(
  session: TimeSession,
  nowMs: number = Date.now(),
  lastKnownElapsedSeconds: number = 0,
  overrideEndedAtMs?: number
): TimeSession {
  const effectiveEndMs = overrideEndedAtMs ?? nowMs;
  const { elapsedSeconds, clockAnomaly } = computeSessionElapsed(
    session,
    effectiveEndMs,
    lastKnownElapsedSeconds
  );

  const clampedDuration = Math.min(86400, Math.max(0, elapsedSeconds));
  const endIso =
    session.status === 'paused' && session.paused_at && !overrideEndedAtMs
      ? session.paused_at
      : new Date(effectiveEndMs).toISOString();
  const updatedIso = new Date(nowMs).toISOString();

  return {
    ...session,
    status: 'completed',
    ended_at: endIso,
    paused_at: null,
    duration_seconds: clampedDuration,
    clock_anomaly: session.clock_anomaly || clockAnomaly,
    version: session.version + 1,
    updated_at: updatedIso,
  };
}

export function discardTimerSession(
  session: TimeSession,
  nowMs: number = Date.now()
): TimeSession {
  const nowIso = new Date(nowMs).toISOString();
  return {
    ...session,
    status: 'discarded',
    ended_at: nowIso,
    paused_at: null,
    duration_seconds: 0,
    deleted_at: nowIso,
    version: session.version + 1,
    updated_at: nowIso,
  };
}

export function isSessionPotentiallyAbandoned(
  session: TimeSession,
  nowMs: number = Date.now()
): boolean {
  if (session.status !== 'running' || session.deleted_at) return false;
  const { elapsedSeconds } = computeSessionElapsed(session, nowMs);
  return elapsedSeconds >= ABANDONED_TIMER_THRESHOLD_SECONDS;
}
