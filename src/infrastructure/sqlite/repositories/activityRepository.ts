import type {
  Activity,
  ActivityStatus,
  ActivityWithDetails,
  Project,
  TimeSession,
} from '@/domain/entities';
import { calculateNonOverlappingTrackedSeconds } from '@/domain/services/intervals';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { enqueueOutboxMutation } from '@/infrastructure/sqlite/repositories/outboxHelper';
import { AppError } from '@/shared/types/errors';
import { toLocalDateString } from '@/shared/utils/dates';
import { generateUuid } from '@/shared/utils/uuid';

interface TimeSessionRow extends Omit<TimeSession, 'clock_anomaly'> {
  clock_anomaly: number;
}

function mapSessionRow(row: TimeSessionRow): TimeSession {
  return {
    ...row,
    clock_anomaly: row.clock_anomaly === 1,
  };
}

export interface TimelineQueryOptions {
  search?: string;
  projectId?: string | null;
  status?: ActivityStatus | 'all';
  source?: Activity['source'] | 'all';
  startDate?: string;
  endDate?: string;
  sort?: 'newest' | 'oldest';
  limit?: number;
  offset?: number;
}

export const activityRepository = {
  async hydrateActivities(userId: string, activities: Activity[]): Promise<ActivityWithDetails[]> {
    if (activities.length === 0) return [];
    const db = await getDatabase();

    const projectIds = Array.from(
      new Set(activities.map((a) => a.project_id).filter((id): id is string => Boolean(id)))
    );
    const projectMap = new Map<string, Project>();
    if (projectIds.length > 0) {
      const projPlaceholders = projectIds.map(() => '?').join(',');
      const projects = await db.getAllAsync<Project>(
        `SELECT * FROM projects
         WHERE user_id = ? AND deleted_at IS NULL AND id IN (${projPlaceholders});`,
        userId,
        ...projectIds
      );
      for (const p of projects) {
        projectMap.set(p.id, p);
      }
    }

    const placeholders = activities.map(() => '?').join(',');
    const sessionRows = await db.getAllAsync<TimeSessionRow>(
      `SELECT * FROM time_sessions
       WHERE user_id = ? AND deleted_at IS NULL AND activity_id IN (${placeholders})
       ORDER BY created_at ASC;`,
      userId,
      ...activities.map((a) => a.id)
    );

    const sessionsByActivity = new Map<string, TimeSession[]>();
    for (const row of sessionRows) {
      const s = mapSessionRow(row);
      const list = sessionsByActivity.get(s.activity_id) ?? [];
      list.push(s);
      sessionsByActivity.set(s.activity_id, list);
    }

    return activities.map((act) => {
      const sessions = sessionsByActivity.get(act.id) ?? [];
      const { totalSeconds } = calculateNonOverlappingTrackedSeconds(sessions);
      return {
        ...act,
        project: act.project_id ? projectMap.get(act.project_id) ?? null : null,
        sessions,
        total_duration_seconds: totalSeconds,
      };
    });
  },

  async listByDate(userId: string, dateStr: string): Promise<ActivityWithDetails[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<Activity>(
      `SELECT * FROM activities
       WHERE user_id = ? AND activity_date = ? AND deleted_at IS NULL
       ORDER BY created_at DESC;`,
      userId,
      dateStr
    );
    return this.hydrateActivities(userId, rows);
  },

  async listTimeline(userId: string, opts: TimelineQueryOptions = {}): Promise<ActivityWithDetails[]> {
    const db = await getDatabase();
    const params: unknown[] = [userId];
    let where = `user_id = ? AND deleted_at IS NULL`;

    if (opts.projectId) {
      where += ` AND project_id = ?`;
      params.push(opts.projectId);
    }
    if (opts.status && opts.status !== 'all') {
      where += ` AND status = ?`;
      params.push(opts.status);
    }
    if (opts.source && opts.source !== 'all') {
      where += ` AND source = ?`;
      params.push(opts.source);
    }
    if (opts.startDate) {
      where += ` AND activity_date >= ?`;
      params.push(opts.startDate);
    }
    if (opts.endDate) {
      where += ` AND activity_date <= ?`;
      params.push(opts.endDate);
    }
    if (opts.search && opts.search.trim()) {
      const term = `%${opts.search.trim().toLowerCase()}%`;
      where += ` AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ?)`;
      params.push(term, term);
    }

    const dir = opts.sort === 'oldest' ? 'ASC' : 'DESC';
    const limit = opts.limit ?? 30;
    const offset = opts.offset ?? 0;

    const rows = await db.getAllAsync<Activity>(
      `SELECT * FROM activities
       WHERE ${where}
       ORDER BY activity_date ${dir}, created_at ${dir}
       LIMIT ? OFFSET ?;`,
      ...params,
      limit,
      offset
    );

    return this.hydrateActivities(userId, rows);
  },

  async listAllRaw(userId: string): Promise<{ activities: Activity[]; sessions: TimeSession[] }> {
    const db = await getDatabase();
    const activities = await db.getAllAsync<Activity>(
      `SELECT * FROM activities WHERE user_id = ? AND deleted_at IS NULL ORDER BY activity_date DESC, created_at DESC;`,
      userId
    );
    const sessionRows = await db.getAllAsync<TimeSessionRow>(
      `SELECT * FROM time_sessions WHERE user_id = ? AND deleted_at IS NULL;`,
      userId
    );
    return {
      activities,
      sessions: sessionRows.map(mapSessionRow),
    };
  },

  async listRangeRaw(
    userId: string,
    startDate: string,
    endDate: string
  ): Promise<{ activities: Activity[]; sessions: TimeSession[] }> {
    const db = await getDatabase();
    const activities = await db.getAllAsync<Activity>(
      `SELECT * FROM activities
       WHERE user_id = ? AND deleted_at IS NULL AND activity_date >= ? AND activity_date <= ?
       ORDER BY activity_date DESC, created_at DESC;`,
      userId,
      startDate,
      endDate
    );
    if (activities.length === 0) {
      return { activities: [], sessions: [] };
    }
    const placeholders = activities.map(() => '?').join(',');
    const sessionRows = await db.getAllAsync<TimeSessionRow>(
      `SELECT * FROM time_sessions
       WHERE user_id = ? AND deleted_at IS NULL AND activity_id IN (${placeholders});`,
      userId,
      ...activities.map((a) => a.id)
    );
    return {
      activities,
      sessions: sessionRows.map(mapSessionRow),
    };
  },

  async listSessionsForDate(userId: string, dateStr: string): Promise<TimeSession[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TimeSessionRow>(
      `SELECT ts.* FROM time_sessions ts
       INNER JOIN activities a ON a.id = ts.activity_id
       WHERE ts.user_id = ? AND ts.deleted_at IS NULL AND a.deleted_at IS NULL
         AND a.activity_date = ?;`,
      userId,
      dateStr
    );
    return rows.map(mapSessionRow);
  },

  async getById(userId: string, activityId: string): Promise<ActivityWithDetails | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<Activity>(
      `SELECT * FROM activities WHERE user_id = ? AND id = ? AND deleted_at IS NULL;`,
      userId,
      activityId
    );
    if (!row) return null;
    const hydrated = await this.hydrateActivities(userId, [row]);
    return hydrated[0] ?? null;
  },

  async getMonthActivityCounts(
    userId: string,
    year: number,
    monthIndexZeroBased: number
  ): Promise<Record<string, number>> {
    const db = await getDatabase();
    const monthStr = `${year}-${String(monthIndexZeroBased + 1).padStart(2, '0')}`;
    const rows = await db.getAllAsync<{ activity_date: string; cnt: number }>(
      `SELECT activity_date, COUNT(*) AS cnt
       FROM activities
       WHERE user_id = ? AND deleted_at IS NULL AND activity_date LIKE ?
       GROUP BY activity_date;`,
      userId,
      `${monthStr}-%`
    );
    const counts: Record<string, number> = {};
    for (const r of rows) {
      counts[r.activity_date] = Number(r.cnt ?? 0);
    }
    return counts;
  },

  async createQuickNote(
    userId: string,
    input: {
      title: string;
      projectId?: string | null;
      status?: ActivityStatus;
      activityDate?: string;
      description?: string;
    }
  ): Promise<Activity> {
    const now = new Date().toISOString();
    const activity: Activity = {
      id: generateUuid(),
      user_id: userId,
      project_id: input.projectId ?? null,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      activity_date: input.activityDate ?? toLocalDateString(),
      status: input.status ?? 'completed',
      source: 'quick_note',
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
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
    });

    return activity;
  },

  async createManualEntry(
    userId: string,
    input: {
      title: string;
      projectId?: string | null;
      activityDate: string;
      description?: string;
      status?: ActivityStatus;
      startedAt: string | null;
      endedAt: string | null;
      durationSeconds: number;
    }
  ): Promise<{ activity: Activity; session: TimeSession }> {
    const now = new Date().toISOString();
    const activity: Activity = {
      id: generateUuid(),
      user_id: userId,
      project_id: input.projectId ?? null,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      activity_date: input.activityDate,
      status: input.status ?? 'completed',
      source: 'manual',
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    const session: TimeSession = {
      id: generateUuid(),
      user_id: userId,
      activity_id: activity.id,
      source: 'manual',
      status: 'completed',
      started_at: input.startedAt,
      ended_at: input.endedAt,
      paused_at: null,
      accumulated_paused_seconds: 0,
      duration_seconds: Math.max(0, Math.round(input.durationSeconds)),
      clock_anomaly: false,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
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

      await db.runAsync(
        `INSERT INTO time_sessions (
          id, user_id, activity_id, source, status, started_at, ended_at, paused_at,
          accumulated_paused_seconds, duration_seconds, clock_anomaly, version,
          created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 0, 1, ?, ?, NULL);`,
        session.id,
        session.user_id,
        session.activity_id,
        session.source,
        session.status,
        session.started_at,
        session.ended_at,
        session.duration_seconds,
        session.created_at,
        session.updated_at
      );

      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'activities',
        entityId: activity.id,
        operation: 'upsert',
        payload: activity,
      });
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'time_sessions',
        entityId: session.id,
        operation: 'upsert',
        payload: session,
      });
    });

    return { activity, session };
  },

  async updateActivity(
    userId: string,
    activityId: string,
    expectedVersion: number,
    patch: {
      title: string;
      projectId: string | null;
      activityDate: string;
      status: ActivityStatus;
      description: string;
      overrideDurationMinutes?: number | null;
    }
  ): Promise<Activity> {
    const existing = await this.getById(userId, activityId);
    if (!existing) {
      throw new AppError('RECORD_NOT_FOUND', 'Activity could not be found.');
    }
    if (existing.version !== expectedVersion) {
      throw new AppError(
        'SYNC_CONFLICT',
        'This activity was modified elsewhere. Refresh before saving.'
      );
    }

    const now = new Date().toISOString();
    const updated: Activity = {
      id: existing.id,
      user_id: existing.user_id,
      project_id: patch.projectId,
      title: patch.title.trim(),
      description: patch.description.trim(),
      activity_date: patch.activityDate,
      status: patch.status,
      source: existing.source,
      version: existing.version + 1,
      created_at: existing.created_at,
      updated_at: now,
      deleted_at: null,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE activities SET
          project_id = ?, title = ?, description = ?, activity_date = ?,
          status = ?, version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?;`,
        updated.project_id,
        updated.title,
        updated.description,
        updated.activity_date,
        updated.status,
        updated.version,
        updated.updated_at,
        activityId,
        userId
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'activities',
        entityId: activityId,
        operation: 'upsert',
        payload: updated,
      });

      if (
        patch.overrideDurationMinutes !== undefined &&
        patch.overrideDurationMinutes !== null
      ) {
        const targetSeconds = Math.max(0, Math.round(patch.overrideDurationMinutes * 60));
        const primaryManual = existing.sessions.find((s) => s.status === 'completed');
        if (primaryManual) {
          const updatedSession: TimeSession = {
            ...primaryManual,
            duration_seconds: targetSeconds,
            started_at: null,
            ended_at: null,
            version: primaryManual.version + 1,
            updated_at: now,
          };
          await db.runAsync(
            `UPDATE time_sessions SET
              duration_seconds = ?, started_at = NULL, ended_at = NULL,
              version = ?, updated_at = ?
             WHERE id = ? AND user_id = ?;`,
            updatedSession.duration_seconds,
            updatedSession.version,
            updatedSession.updated_at,
            updatedSession.id,
            userId
          );
          await enqueueOutboxMutation(db, {
            userId,
            entityType: 'time_sessions',
            entityId: updatedSession.id,
            operation: 'upsert',
            payload: updatedSession,
          });
        } else if (targetSeconds > 0) {
          const newSession: TimeSession = {
            id: generateUuid(),
            user_id: userId,
            activity_id: activityId,
            source: 'manual',
            status: 'completed',
            started_at: null,
            ended_at: null,
            paused_at: null,
            accumulated_paused_seconds: 0,
            duration_seconds: targetSeconds,
            clock_anomaly: false,
            version: 1,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          };
          await db.runAsync(
            `INSERT INTO time_sessions (
              id, user_id, activity_id, source, status, started_at, ended_at, paused_at,
              accumulated_paused_seconds, duration_seconds, clock_anomaly, version,
              created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, 'manual', 'completed', NULL, NULL, NULL, 0, ?, 0, 1, ?, ?, NULL);`,
            newSession.id,
            userId,
            activityId,
            newSession.duration_seconds,
            now,
            now
          );
          await enqueueOutboxMutation(db, {
            userId,
            entityType: 'time_sessions',
            entityId: newSession.id,
            operation: 'upsert',
            payload: newSession,
          });
        }
      }
    });

    return updated;
  },

  async softDelete(userId: string, activityId: string): Promise<void> {
    const existing = await this.getById(userId, activityId);
    if (!existing) return;

    const now = new Date().toISOString();
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE activities SET deleted_at = ?, version = version + 1, updated_at = ?
         WHERE id = ? AND user_id = ?;`,
        now,
        now,
        activityId,
        userId
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'activities',
        entityId: activityId,
        operation: 'delete',
        payload: { ...existing, deleted_at: now, version: existing.version + 1, updated_at: now },
      });

      for (const s of existing.sessions) {
        await db.runAsync(
          `UPDATE time_sessions SET deleted_at = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND user_id = ?;`,
          now,
          now,
          s.id,
          userId
        );
        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'time_sessions',
          entityId: s.id,
          operation: 'delete',
          payload: { ...s, deleted_at: now, version: s.version + 1, updated_at: now },
        });
      }

      // ADR-002: Soft-deleting an Activity preserves linked Memory Items,
      // detaching activity_id while keeping valid project_id intact.
      // Outbox sync for detached memory_items will be wired in MOR-004/MOR-005
      // once SyncEntityType includes 'memory_items'.
      await db.runAsync(
        `UPDATE memory_items
         SET activity_id = NULL, version = version + 1, updated_at = ?
         WHERE activity_id = ? AND user_id = ? AND deleted_at IS NULL;`,
        now,
        activityId,
        userId
      );
    });
  },

  async restoreDeleted(userId: string, activityId: string): Promise<void> {
    const now = new Date().toISOString();
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE activities SET deleted_at = NULL, version = version + 1, updated_at = ?
         WHERE id = ? AND user_id = ?;`,
        now,
        activityId,
        userId
      );
      await db.runAsync(
        `UPDATE time_sessions SET deleted_at = NULL, version = version + 1, updated_at = ?
         WHERE activity_id = ? AND user_id = ? AND status = 'completed';`,
        now,
        activityId,
        userId
      );
      const restored = await db.getFirstAsync<Activity>(
        `SELECT * FROM activities WHERE id = ? AND user_id = ?;`,
        activityId,
        userId
      );
      if (restored) {
        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'activities',
          entityId: activityId,
          operation: 'upsert',
          payload: restored,
        });
      }
    });
  },
};
