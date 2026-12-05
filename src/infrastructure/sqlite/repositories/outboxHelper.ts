import type { SyncEntityType } from '@/domain/entities';
import type { DbExecutor } from '@/infrastructure/sqlite/database';
import { generateUuid } from '@/shared/utils/uuid';

/**
 * Enqueues a sync outbox mutation and coalesces multiple pending updates
 * targeting the same entity so reconnect syncs only push the latest state.
 */
export async function enqueueOutboxMutation(
  db: DbExecutor,
  params: {
    userId: string;
    entityType: SyncEntityType;
    entityId: string;
    operation: 'upsert' | 'delete';
    payload: unknown;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const payloadJson = JSON.stringify(params.payload);

  const existing = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM sync_outbox
     WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND status = 'pending'
     LIMIT 1;`,
    params.userId,
    params.entityType,
    params.entityId
  );

  if (existing) {
    await db.runAsync(
      `UPDATE sync_outbox
       SET operation = ?, payload_json = ?, idempotency_key = ?, attempts = 0,
           next_retry_at = ?, last_error = NULL, created_at = ?
       WHERE id = ?;`,
      params.operation,
      payloadJson,
      generateUuid(),
      nowIso,
      nowIso,
      existing.id
    );
    return;
  }

  await db.runAsync(
    `INSERT INTO sync_outbox (
      id, user_id, entity_type, entity_id, operation, payload_json,
      idempotency_key, attempts, next_retry_at, status, last_error, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', NULL, ?);`,
    generateUuid(),
    params.userId,
    params.entityType,
    params.entityId,
    params.operation,
    payloadJson,
    generateUuid(),
    nowIso,
    nowIso
  );
}
