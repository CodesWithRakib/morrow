import type { SyncEntityType } from '@/domain/entities';
import type { DbExecutor } from '@/infrastructure/sqlite/database';
import { generateUuid } from '@/shared/utils/uuid';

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
    JSON.stringify(params.payload),
    generateUuid(),
    nowIso,
    nowIso
  );
}
