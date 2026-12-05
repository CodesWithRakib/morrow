import type { Activity, Project, TimeSession } from '@/domain/entities';
import {
  discardTimerSession,
  pauseTimerSession,
  resumeTimerSession,
  startTimerSession,
  stopTimerSession,
} from '@/domain/services/timerEngine';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { enqueueOutboxMutation } from '@/infrastructure/sqlite/repositories/outboxHelper';
import { AppError } from '@/shared/types/errors';
import { toLocalDateString } from '@/shared/utils/dates';
import { generateUuid } from '@/shared/utils/uuid';

interface TimeSessionRow extends Omit<TimeSession, 'clock_anomaly'> {
  clock_anomaly: number;
}

export interface ActiveTimerContext {
  session: TimeSession;
  activity: Activity;
  project: Project | null;
}

function mapRow(row: TimeSessionRow): TimeSession {
  return {
    ...row,
    clock_anomaly: row.clock_anomaly === 1,
  };
}

export const timerRepository = {
  async getActiveTimer(userId: string): Promise<ActiveTimerContext | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<TimeSessionRow>(
      `SELECT * FROM time_sessions
       WHERE user_id = ? AND status IN ('running', 'paused') AND deleted_at IS NULL
       LIMIT 1;`,
      userId
    );
    if (!row) return null;

    const activity = await db.getFirstAsync<Activity>(
      `SELECT * FROM activities WHERE id = ? AND user_id = ? AND deleted_at IS NULL;`,
      row.activity_id,
      userId
    );
    if (!activity) return null;

    const project = activity.project_id
      ? await db.getFirstAsync<Project>(
          `SELECT * FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL;`,
          activity.project_id,
          userId
        )
      : null;

    return {
      session: mapRow(row),
      activity,
      project,
    };
  },

  async startNewTimer(
    userId: string,
    input: {
      title: string;
      projectId?: string | null;
      existingActivityId?: string;
      nowMs?: number;
    }
  ): Promise<ActiveTimerContext> {
    const existing = await this.getActiveTimer(userId);
    const nowMs = input.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const db = await getDatabase();
    let activity: Activity | null = null;

    if (input.existingActivityId) {
      activity = await db.getFirstAsync<Activity>(
        `SELECT * FROM activities WHERE id = ? AND user_id = ? AND deleted_at IS NULL;`,
        input.existingActivityId,
        userId
      );
    }

    const isNewActivity = !activity;
    if (!activity) {
      activity = {
        id: generateUuid(),
        user_id: userId,
        project_id: input.projectId ?? null,
        title: input.title.trim(),
        description: '',
        activity_date: toLocalDateString(new Date(nowMs)),
        status: 'in_progress',
        source: 'timer',
        version: 1,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      };
    }

    const session = startTimerSession({
      userId,
      activityId: activity.id,
      nowMs,
      existingActiveSession: existing?.session ?? null,
    });

    await db.withTransactionAsync(async () => {
      if (isNewActivity && activity) {
        await db.runAsync(
          `INSERT INTO activities (
            id, user_id, project_id, title, description, activity_date, status, source,
            version, created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
          activity.id,
          activity.user_id,
          activity.project_id,
          activity.title,
          activity.description,
          activity.activity_date,
          activity.status,
          activity.source,
          activity.version,
          activity.created_at,
          activity.updated_at
        );
        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'activities',
          entityId: activity.id,
          operation: 'upsert',
          payload: activity,
        });
      }

      await db.runAsync(
        `INSERT INTO time_sessions (
          id, user_id, activity_id, source, status, started_at, ended_at, paused_at,
          accumulated_paused_seconds, duration_seconds, clock_anomaly, version,
          created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
        session.id,
        session.user_id,
        session.activity_id,
        session.source,
        session.status,
        session.started_at,
        session.ended_at,
        session.paused_at,
        session.accumulated_paused_seconds,
        session.duration_seconds,
        session.clock_anomaly ? 1 : 0,
        session.version,
        session.created_at,
        session.updated_at
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'time_sessions',
        entityId: session.id,
        operation: 'upsert',
        payload: session,
      });
    });

    const project = activity.project_id
      ? await db.getFirstAsync<Project>(
          `SELECT * FROM projects WHERE id = ? AND user_id = ?;`,
          activity.project_id,
          userId
        )
      : null;

    return { session, activity, project };
  },

  async pause(userId: string, nowMs: number = Date.now()): Promise<ActiveTimerContext> {
    const active = await this.getActiveTimer(userId);
    if (!active) {
      throw new AppError('RECORD_NOT_FOUND', 'No active timer found.');
    }
    const next = pauseTimerSession(active.session, nowMs);
    await persistSessionUpdate(userId, next);
    return { ...active, session: next };
  },

  async resume(userId: string, nowMs: number = Date.now()): Promise<ActiveTimerContext> {
    const active = await this.getActiveTimer(userId);
    if (!active) {
      throw new AppError('RECORD_NOT_FOUND', 'No active timer found.');
    }
    const next = resumeTimerSession(active.session, nowMs);
    await persistSessionUpdate(userId, next);
    return { ...active, session: next };
  },

  async stopAndSave(
    userId: string,
    opts: { nowMs?: number; overrideEndedAtMs?: number; markActivityCompleted?: boolean } = {}
  ): Promise<TimeSession> {
    const active = await this.getActiveTimer(userId);
    if (!active) {
      throw new AppError('RECORD_NOT_FOUND', 'No active timer found.');
    }
    const nowMs = opts.nowMs ?? Date.now();
    const completedSession = stopTimerSession(
      active.session,
      nowMs,
      0,
      opts.overrideEndedAtMs
    );

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await persistSessionRow(db, userId, completedSession);
      if (opts.markActivityCompleted !== false && active.activity.status !== 'completed') {
        const updatedActivity: Activity = {
          ...active.activity,
          status: 'completed',
          version: active.activity.version + 1,
          updated_at: new Date(nowMs).toISOString(),
        };
        await db.runAsync(
          `UPDATE activities SET status = 'completed', version = ?, updated_at = ?
           WHERE id = ? AND user_id = ?;`,
          updatedActivity.version,
          updatedActivity.updated_at,
          updatedActivity.id,
          userId
        );
        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'activities',
          entityId: updatedActivity.id,
          operation: 'upsert',
          payload: updatedActivity,
        });
      }
    });

    return completedSession;
  },

  async discard(userId: string, nowMs: number = Date.now()): Promise<void> {
    const active = await this.getActiveTimer(userId);
    if (!active) return;

    const discarded = discardTimerSession(active.session, nowMs);
    await persistSessionUpdate(userId, discarded);
  },
};

async function persistSessionUpdate(userId: string, session: TimeSession): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await persistSessionRow(db, userId, session);
  });
}

async function persistSessionRow(
  db: Awaited<ReturnType<typeof getDatabase>>,
  userId: string,
  session: TimeSession
): Promise<void> {
  await db.runAsync(
    `UPDATE time_sessions SET
      status = ?, ended_at = ?, paused_at = ?, accumulated_paused_seconds = ?,
      duration_seconds = ?, clock_anomaly = ?, version = ?, updated_at = ?, deleted_at = ?
     WHERE id = ? AND user_id = ?;`,
    session.status,
    session.ended_at,
    session.paused_at,
    session.accumulated_paused_seconds,
    session.duration_seconds,
    session.clock_anomaly ? 1 : 0,
    session.version,
    session.updated_at,
    session.deleted_at,
    session.id,
    userId
  );
  await enqueueOutboxMutation(db, {
    userId,
    entityType: 'time_sessions',
    entityId: session.id,
    operation: session.deleted_at ? 'delete' : 'upsert',
    payload: session,
  });
}
