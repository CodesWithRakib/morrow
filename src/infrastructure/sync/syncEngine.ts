import NetInfo from '@react-native-community/netinfo';
import type {
  SyncConflict,
  SyncEntityType,
  SyncOutboxItem,
} from '@/domain/entities';
import {
  calculateBackoffSeconds,
  classifyRemoteMerge,
  MAX_OUTBOX_ATTEMPTS,
  sortOutboxByDependency,
} from '@/domain/services/syncPolicy';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { getSupabaseClient, isSupabaseConfigured } from '@/infrastructure/supabase/client';
import { generateUuid } from '@/shared/utils/uuid';
import { logger } from '@/shared/utils/logger';

export interface SyncRunResult {
  pushedCount: number;
  pulledCount: number;
  conflictCount: number;
  pendingCount: number;
  status: 'synced' | 'offline' | 'local_only' | 'error';
  message?: string;
  changedEntities?: SyncEntityType[];
}

function isTransportFailure(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('network request failed') ||
    m.includes('failed to fetch') ||
    m.includes('network error') ||
    m.includes('timed out') ||
    m.includes('timeout') ||
    m.includes('socket')
  );
}

const PULL_TABLES: SyncEntityType[] = [
  'profiles',
  'projects',
  'activities',
  'time_sessions',
  'daily_notes',
  'saved_reports',
  'reminders',
];

function normalizePayloadForPostgres(
  entityType: SyncEntityType,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const copy = { ...payload };
  if (entityType === 'profiles') {
    copy.onboarding_completed = Boolean(copy.onboarding_completed);
  }
  if (entityType === 'time_sessions') {
    copy.clock_anomaly = Boolean(copy.clock_anomaly);
  }
  if (entityType === 'reminders') {
    copy.enabled = Boolean(copy.enabled);
    copy.quiet_hours_enabled = Boolean(copy.quiet_hours_enabled);
  }
  return copy;
}

const inFlightSyncs = new Map<string, Promise<SyncRunResult>>();

async function executeSyncNow(userId: string): Promise<SyncRunResult> {
    const db = await getDatabase();
    const pendingRow = await db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');`,
      userId
    );
    const initialPending = Number(pendingRow?.cnt ?? 0);

    if (!isSupabaseConfigured()) {
      return {
        pushedCount: 0,
        pulledCount: 0,
        conflictCount: 0,
        pendingCount: initialPending,
        status: 'local_only',
      };
    }

    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      return {
        pushedCount: 0,
        pulledCount: 0,
        conflictCount: 0,
        pendingCount: initialPending,
        status: 'offline',
      };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        pushedCount: 0,
        pulledCount: 0,
        conflictCount: 0,
        pendingCount: initialPending,
        status: 'local_only',
      };
    }

    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session || sessionData.session.user.id !== userId) {
      return {
        pushedCount: 0,
        pulledCount: 0,
        conflictCount: 0,
        pendingCount: initialPending,
        status: 'local_only',
      };
    }

    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCount = 0;
    const changedSet = new Set<SyncEntityType>();

    try {
      const nowIso = new Date().toISOString();
      const rawOutbox = await db.getAllAsync<SyncOutboxItem>(
        `SELECT * FROM sync_outbox
         WHERE user_id = ? AND status = 'pending' AND next_retry_at <= ?
         ORDER BY created_at ASC;`,
        userId,
        nowIso
      );

      const ordered = sortOutboxByDependency(rawOutbox);

      for (const item of ordered) {
        const payload = JSON.parse(item.payload_json) as Record<string, unknown>;
        const pgPayload = normalizePayloadForPostgres(item.entity_type, payload);

        const { error } = await supabase
          .from(item.entity_type)
          .upsert(pgPayload, { onConflict: 'id' });

        if (!error) {
          await db.runAsync(
            `DELETE FROM sync_outbox WHERE id = ? AND idempotency_key = ?;`,
            item.id,
            item.idempotency_key
          );
          pushedCount += 1;
        } else {
          const nextAttempts = item.attempts + 1;
          const isDead = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
          const delaySec = calculateBackoffSeconds(nextAttempts, 0.1);
          const nextRetryIso = new Date(Date.now() + delaySec * 1000).toISOString();
          await db.runAsync(
            `UPDATE sync_outbox
             SET attempts = ?, next_retry_at = ?, status = ?, last_error = ?
             WHERE id = ? AND idempotency_key = ?;`,
            nextAttempts,
            nextRetryIso,
            isDead ? 'dead_letter' : 'pending',
            error.message,
            item.id,
            item.idempotency_key
          );
          // Abort remaining outbox items immediately when connectivity drops mid-sync
          // so child records are not marked failed or burned through retry attempts.
          if (isTransportFailure(error.message)) {
            const remainingRow = await db.getFirstAsync<{ cnt: number }>(
              `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');`,
              userId
            );
            return {
              pushedCount,
              pulledCount,
              conflictCount,
              pendingCount: Number(remainingRow?.cnt ?? 0),
              status: 'offline',
              message: error.message,
            };
          }
        }
      }

      // Incremental Pull: fetch metadata & pending outbox keys once before looping
      const meta = await db.getFirstAsync<{ last_sync_at: string | null }>(
        `SELECT last_sync_at FROM sync_metadata WHERE user_id = ?;`,
        userId
      );
      const cursor = meta?.last_sync_at ?? '1970-01-01T00:00:00.000Z';
      let maxSeenUpdatedAt = cursor;

      const pendingOutboxRows = await db.getAllAsync<{
        entity_type: SyncEntityType;
        entity_id: string;
      }>(
        `SELECT DISTINCT entity_type, entity_id FROM sync_outbox
         WHERE user_id = ? AND status = 'pending';`,
        userId
      );
      const pendingEntityKeys = new Set(
        pendingOutboxRows.map((p) => `${p.entity_type}:${p.entity_id}`)
      );

      const pulledByTable: { table: SyncEntityType; rows: Record<string, unknown>[] }[] = [];
      for (const table of PULL_TABLES) {
        const ownerCol = table === 'profiles' ? 'id' : 'user_id';
        const { data: rows, error } = await supabase
          .from(table)
          .select('*')
          .eq(ownerCol, userId)
          .gt('updated_at', cursor)
          .order('updated_at', { ascending: true });

        if (error) {
          throw new Error(`Incremental pull failed for ${table}: ${error.message}`);
        }
        if (rows && rows.length > 0) {
          pulledByTable.push({ table, rows: rows as Record<string, unknown>[] });
        }
      }

      await db.withTransactionAsync(async () => {
        for (const { table, rows } of pulledByTable) {
          for (const remote of rows) {
            const id = String(remote.id);
            const remoteUpdatedAt = String(remote.updated_at ?? '');
            const remoteVersion = Number(remote.version ?? 1);
            if (remoteUpdatedAt > maxSeenUpdatedAt) {
              maxSeenUpdatedAt = remoteUpdatedAt;
            }

            const hasPendingLocalOutbox = pendingEntityKeys.has(`${table}:${id}`);
            const localRow = await db.getFirstAsync<{ updated_at: string; version: number }>(
              `SELECT updated_at, version FROM ${table} WHERE id = ?;`,
              id
            );

            const decision = classifyRemoteMerge({
              hasPendingLocalOutbox,
              localUpdatedAt: localRow?.updated_at ?? null,
              remoteUpdatedAt,
              localVersion: localRow?.version ?? null,
              remoteVersion,
            });

            if (decision === 'preserve_conflict') {
              const localFull = await db.getFirstAsync<Record<string, unknown>>(
                `SELECT * FROM ${table} WHERE id = ?;`,
                id
              );
              const existingConflict = await db.getFirstAsync<{ id: string }>(
                `SELECT id FROM sync_conflicts
                 WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND resolved_at IS NULL
                 LIMIT 1;`,
                userId,
                table,
                id
              );
              const nowConflictIso = new Date().toISOString();
              if (existingConflict) {
                await db.runAsync(
                  `UPDATE sync_conflicts
                   SET local_payload_json = ?, server_payload_json = ?, detected_at = ?
                   WHERE id = ?;`,
                  JSON.stringify(localFull ?? {}),
                  JSON.stringify(remote),
                  nowConflictIso,
                  existingConflict.id
                );
              } else {
                await db.runAsync(
                  `INSERT INTO sync_conflicts (
                    id, user_id, entity_type, entity_id, local_payload_json, server_payload_json, detected_at, resolved_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL);`,
                  generateUuid(),
                  userId,
                  table,
                  id,
                  JSON.stringify(localFull ?? {}),
                  JSON.stringify(remote),
                  nowConflictIso
                );
              }
              conflictCount += 1;
              changedSet.add(table);
              continue;
            }

            if (decision === 'apply_remote') {
              await applyRemoteRowToSqlite(db, table, remote);
              pulledCount += 1;
              changedSet.add(table);
            }
          }
        }

        const syncNowIso = new Date().toISOString();
        await db.runAsync(
          `INSERT INTO sync_metadata (id, user_id, last_sync_at, sync_cursor, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET last_sync_at = excluded.last_sync_at, sync_cursor = excluded.sync_cursor, updated_at = excluded.updated_at;`,
          generateUuid(),
          userId,
          maxSeenUpdatedAt,
          maxSeenUpdatedAt,
          syncNowIso
        );
      });

      const remainingRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');`,
        userId
      );

      return {
        pushedCount,
        pulledCount,
        conflictCount,
        pendingCount: Number(remainingRow?.cnt ?? 0),
        status: 'synced',
        changedEntities: Array.from(changedSet),
      };
    } catch (err) {
      logger.error('Sync run failed', err);
      const remainingRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');`,
        userId
      );
      return {
        pushedCount,
        pulledCount,
        conflictCount,
        pendingCount: Number(remainingRow?.cnt ?? 0),
        status: 'error',
        message: err instanceof Error ? err.message : 'Sync failed',
      };
    }
}

export const syncEngine = {
  syncNow(userId: string): Promise<SyncRunResult> {
    const existing = inFlightSyncs.get(userId);
    if (existing) {
      return existing;
    }
    const run = executeSyncNow(userId).finally(() => {
      if (inFlightSyncs.get(userId) === run) {
        inFlightSyncs.delete(userId);
      }
    });
    inFlightSyncs.set(userId, run);
    return run;
  },

  async resolveConflict(
    userId: string,
    conflict: SyncConflict,
    choice: 'keep_local' | 'use_server'
  ): Promise<void> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      if (choice === 'use_server') {
        const remote = JSON.parse(conflict.server_payload_json) as Record<string, unknown>;
        await applyRemoteRowToSqlite(db, conflict.entity_type, remote);
        await db.runAsync(
          `DELETE FROM sync_outbox WHERE user_id = ? AND entity_type = ? AND entity_id = ?;`,
          userId,
          conflict.entity_type,
          conflict.entity_id
        );
      } else {
        const local = JSON.parse(conflict.local_payload_json) as Record<string, unknown>;
        const server = JSON.parse(conflict.server_payload_json) as Record<string, unknown>;
        const bumpedVersion = Math.max(Number(local.version ?? 1), Number(server.version ?? 1)) + 1;
        local.version = bumpedVersion;
        local.updated_at = now;
        await db.runAsync(
          `INSERT INTO sync_outbox (
            id, user_id, entity_type, entity_id, operation, payload_json,
            idempotency_key, attempts, next_retry_at, status, last_error, created_at
          ) VALUES (?, ?, ?, ?, 'upsert', ?, ?, 0, ?, 'pending', NULL, ?);`,
          generateUuid(),
          userId,
          conflict.entity_type,
          conflict.entity_id,
          JSON.stringify(local),
          generateUuid(),
          now,
          now
        );
      }

      await db.runAsync(
        `UPDATE sync_conflicts SET resolved_at = ? WHERE id = ? AND user_id = ?;`,
        now,
        conflict.id,
        userId
      );
    });
  },
};

async function applyRemoteRowToSqlite(
  db: Awaited<ReturnType<typeof getDatabase>>,
  table: SyncEntityType,
  row: Record<string, unknown>
): Promise<void> {
  // Use ON CONFLICT DO UPDATE rather than INSERT OR REPLACE so SQLite
  // foreign keys never fire ON DELETE CASCADE / SET NULL on child rows.
  switch (table) {
    case 'profiles':
      await db.runAsync(
        `INSERT INTO profiles (
          id, display_name, email, timezone, locale, work_type, working_style,
          daily_target_minutes, theme_preference, week_starts_on, onboarding_completed,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          display_name = excluded.display_name,
          email = excluded.email,
          timezone = excluded.timezone,
          locale = excluded.locale,
          work_type = excluded.work_type,
          working_style = excluded.working_style,
          daily_target_minutes = excluded.daily_target_minutes,
          theme_preference = excluded.theme_preference,
          week_starts_on = excluded.week_starts_on,
          onboarding_completed = excluded.onboarding_completed,
          version = excluded.version,
          updated_at = excluded.updated_at;`,
        row.id,
        row.display_name,
        row.email ?? '',
        row.timezone ?? 'UTC',
        row.locale ?? 'en-US',
        row.work_type ?? 'developer',
        row.working_style ?? 'deep_focus',
        row.daily_target_minutes ?? null,
        row.theme_preference ?? 'system',
        row.week_starts_on ?? 1,
        row.onboarding_completed ? 1 : 0,
        row.version ?? 1,
        row.created_at,
        row.updated_at
      );
      break;
    case 'projects':
      await db.runAsync(
        `INSERT INTO projects (
          id, user_id, name, description, project_type, color, status, archived_at,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          project_type = excluded.project_type,
          color = excluded.color,
          status = excluded.status,
          archived_at = excluded.archived_at,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        row.id,
        row.user_id,
        row.name,
        row.description ?? '',
        row.project_type ?? 'client',
        row.color ?? 'olive',
        row.status ?? 'active',
        row.archived_at ?? null,
        row.version ?? 1,
        row.created_at,
        row.updated_at,
        row.deleted_at ?? null
      );
      break;
    case 'activities':
      await db.runAsync(
        `INSERT INTO activities (
          id, user_id, project_id, title, description, activity_date, status, source,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          project_id = excluded.project_id,
          title = excluded.title,
          description = excluded.description,
          activity_date = excluded.activity_date,
          status = excluded.status,
          source = excluded.source,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        row.id,
        row.user_id,
        row.project_id ?? null,
        row.title,
        row.description ?? '',
        row.activity_date,
        row.status ?? 'completed',
        row.source ?? 'quick_note',
        row.version ?? 1,
        row.created_at,
        row.updated_at,
        row.deleted_at ?? null
      );
      break;
    case 'time_sessions':
      await db.runAsync(
        `INSERT INTO time_sessions (
          id, user_id, activity_id, source, status, started_at, ended_at, paused_at,
          accumulated_paused_seconds, duration_seconds, clock_anomaly, version,
          created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          activity_id = excluded.activity_id,
          source = excluded.source,
          status = excluded.status,
          started_at = excluded.started_at,
          ended_at = excluded.ended_at,
          paused_at = excluded.paused_at,
          accumulated_paused_seconds = excluded.accumulated_paused_seconds,
          duration_seconds = excluded.duration_seconds,
          clock_anomaly = excluded.clock_anomaly,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        row.id,
        row.user_id,
        row.activity_id,
        row.source ?? 'manual',
        row.status ?? 'completed',
        row.started_at ?? null,
        row.ended_at ?? null,
        row.paused_at ?? null,
        row.accumulated_paused_seconds ?? 0,
        row.duration_seconds ?? 0,
        row.clock_anomaly ? 1 : 0,
        row.version ?? 1,
        row.created_at,
        row.updated_at,
        row.deleted_at ?? null
      );
      break;
    case 'daily_notes':
      await db.runAsync(
        `INSERT INTO daily_notes (
          id, user_id, note_date, went_well, needs_attention, general_note,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          note_date = excluded.note_date,
          went_well = excluded.went_well,
          needs_attention = excluded.needs_attention,
          general_note = excluded.general_note,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        row.id,
        row.user_id,
        row.note_date,
        row.went_well ?? '',
        row.needs_attention ?? '',
        row.general_note ?? '',
        row.version ?? 1,
        row.created_at,
        row.updated_at,
        row.deleted_at ?? null
      );
      break;
    case 'saved_reports':
      await db.runAsync(
        `INSERT INTO saved_reports (
          id, user_id, report_type, title, start_date, end_date, project_id,
          generated_content, edited_content, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          report_type = excluded.report_type,
          title = excluded.title,
          start_date = excluded.start_date,
          end_date = excluded.end_date,
          project_id = excluded.project_id,
          generated_content = excluded.generated_content,
          edited_content = excluded.edited_content,
          version = excluded.version,
          updated_at = excluded.updated_at,
          deleted_at = excluded.deleted_at;`,
        row.id,
        row.user_id,
        row.report_type,
        row.title,
        row.start_date,
        row.end_date,
        row.project_id ?? null,
        row.generated_content ?? '',
        row.edited_content ?? '',
        row.version ?? 1,
        row.created_at,
        row.updated_at,
        row.deleted_at ?? null
      );
      break;
    case 'reminders':
      await db.runAsync(
        `INSERT INTO reminders (
          id, user_id, type, enabled, local_time, quiet_hours_enabled,
          quiet_start, quiet_end, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          enabled = excluded.enabled,
          local_time = excluded.local_time,
          quiet_hours_enabled = excluded.quiet_hours_enabled,
          quiet_start = excluded.quiet_start,
          quiet_end = excluded.quiet_end,
          version = excluded.version,
          updated_at = excluded.updated_at;`,
        row.id,
        row.user_id,
        row.type,
        row.enabled ? 1 : 0,
        row.local_time,
        row.quiet_hours_enabled ? 1 : 0,
        row.quiet_start ?? '22:00',
        row.quiet_end ?? '08:00',
        row.version ?? 1,
        row.created_at,
        row.updated_at
      );
      break;
  }
}
