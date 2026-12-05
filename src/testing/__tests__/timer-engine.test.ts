import {
  ABANDONED_TIMER_THRESHOLD_SECONDS,
  computeSessionElapsed,
  discardTimerSession,
  isSessionPotentiallyAbandoned,
  pauseTimerSession,
  resumeTimerSession,
  startTimerSession,
  stopTimerSession,
} from '@/domain/services/timerEngine';
import { AppError } from '@/shared/types/errors';

describe('Timestamp-Based Timer Engine', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const activityId = '22222222-2222-4222-8222-222222222222';

  test('computes accurate elapsed duration across app closure without JS interval', () => {
    const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
    const session = startTimerSession({ userId, activityId, nowMs: t0 });

    // Simulate app killed and reopened 42 minutes + 15 seconds later
    const tReopen = t0 + (42 * 60 + 15) * 1000;
    const result = computeSessionElapsed(session, tReopen);

    expect(result.elapsedSeconds).toBe(42 * 60 + 15);
    expect(result.clockAnomaly).toBe(false);
  });

  test('excludes paused duration accurately across pause and resume cycles', () => {
    const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
    let session = startTimerSession({ userId, activityId, nowMs: t0 });

    // Work 25 minutes, then pause
    const tPause1 = t0 + 25 * 60 * 1000;
    session = pauseTimerSession(session, tPause1);
    expect(session.status).toBe('paused');

    // While paused for 40 minutes, elapsed remains frozen at 25m
    const tWhilePaused = tPause1 + 40 * 60 * 1000;
    expect(computeSessionElapsed(session, tWhilePaused).elapsedSeconds).toBe(25 * 60);

    // Resume at +40m, work 15m more, then stop
    session = resumeTimerSession(session, tWhilePaused);
    expect(session.status).toBe('running');
    expect(session.accumulated_paused_seconds).toBe(40 * 60);

    const tStop = tWhilePaused + 15 * 60 * 1000;
    const completed = stopTimerSession(session, tStop);

    expect(completed.status).toBe('completed');
    expect(completed.duration_seconds).toBe((25 + 15) * 60);
  });

  test('prevents starting a second active timer while one is running or paused', () => {
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const running = startTimerSession({ userId, activityId, nowMs: t0 });

    expect(() =>
      startTimerSession({
        userId,
        activityId,
        nowMs: t0 + 5000,
        existingActiveSession: running,
      })
    ).toThrow(AppError);

    const paused = pauseTimerSession(running, t0 + 5000);
    expect(() =>
      startTimerSession({
        userId,
        activityId,
        nowMs: t0 + 10000,
        existingActiveSession: paused,
      })
    ).toThrow('A timer is already active');
  });

  test('handles backward device clock jumps safely without negative elapsed time', () => {
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const session = startTimerSession({ userId, activityId, nowMs: t0 });

    // Simulate clock jumping backward before started_at while last known was 300s
    const backwardsNow = t0 - 600 * 1000;
    const res = computeSessionElapsed(session, backwardsNow, 300);

    expect(res.elapsedSeconds).toBe(300);
    expect(res.clockAnomaly).toBe(true);
  });

  test('detects potentially abandoned sessions running >= 12 hours', () => {
    const t0 = Date.UTC(2026, 11, 5, 8, 0, 0);
    const session = startTimerSession({ userId, activityId, nowMs: t0 });

    expect(
      isSessionPotentiallyAbandoned(
        session,
        t0 + (ABANDONED_TIMER_THRESHOLD_SECONDS - 10) * 1000
      )
    ).toBe(false);
    expect(
      isSessionPotentiallyAbandoned(
        session,
        t0 + ABANDONED_TIMER_THRESHOLD_SECONDS * 1000
      )
    ).toBe(true);
  });

  test('discards timer cleanly with 0 duration and tombstone timestamp', () => {
    const t0 = Date.UTC(2026, 11, 5, 8, 0, 0);
    const session = startTimerSession({ userId, activityId, nowMs: t0 });
    const discarded = discardTimerSession(session, t0 + 120_000);

    expect(discarded.status).toBe('discarded');
    expect(discarded.duration_seconds).toBe(0);
    expect(discarded.deleted_at).not.toBeNull();
  });
});
