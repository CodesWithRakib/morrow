import type { MemoryItem } from '@/domain/entities';
import type { DbExecutor } from '@/infrastructure/sqlite/database';
import { logger } from '@/shared/utils/logger';

/**
 * Per-connection cache tracking whether FTS5 (`memory_items_fts`) is available.
 * Keyed by DbExecutor so isolated test databases never share state with the app DB.
 */
const fts5AvailabilityCache = new WeakMap<DbExecutor, boolean>();

export const MEMORY_ITEMS_FTS_DDL: string[] = [
  `CREATE VIRTUAL TABLE IF NOT EXISTS memory_items_fts USING fts5(
    item_id UNINDEXED,
    user_id UNINDEXED,
    title,
    body,
    tags_text,
    tokenize='unicode61'
  );`,
  `CREATE TRIGGER IF NOT EXISTS trg_memory_items_fts_ai
   AFTER INSERT ON memory_items
   WHEN NEW.deleted_at IS NULL AND NEW.review_status = 'approved'
   BEGIN
     INSERT INTO memory_items_fts (item_id, user_id, title, body, tags_text)
     VALUES (NEW.id, NEW.user_id, NEW.title, NEW.body, NEW.tags_json);
   END;`,
  `CREATE TRIGGER IF NOT EXISTS trg_memory_items_fts_au
   AFTER UPDATE ON memory_items
   BEGIN
     DELETE FROM memory_items_fts WHERE item_id = OLD.id;
     INSERT INTO memory_items_fts (item_id, user_id, title, body, tags_text)
     SELECT NEW.id, NEW.user_id, NEW.title, NEW.body, NEW.tags_json
     WHERE NEW.deleted_at IS NULL AND NEW.review_status = 'approved';
   END;`,
  `CREATE TRIGGER IF NOT EXISTS trg_memory_items_fts_ad
   AFTER DELETE ON memory_items
   BEGIN
     DELETE FROM memory_items_fts WHERE item_id = OLD.id;
   END;`,
  `DELETE FROM memory_items_fts;`,
  `INSERT INTO memory_items_fts (item_id, user_id, title, body, tags_text)
   SELECT id, user_id, title, body, tags_json
   FROM memory_items
   WHERE deleted_at IS NULL AND review_status = 'approved';`,
];

/**
 * Probes whether SQLite FTS5 is compiled and runnable on the active executor.
 * Uses a SAVEPOINT so a failed probe never aborts an enclosing migration transaction.
 */
export async function probeFts5Support(db: DbExecutor): Promise<boolean> {
  try {
    await db.execAsync(`SAVEPOINT morrow_fts5_probe;`);
    await db.execAsync(
      `CREATE VIRTUAL TABLE IF NOT EXISTS temp._morrow_fts5_probe USING fts5(x);`
    );
    await db.execAsync(`DROP TABLE IF EXISTS temp._morrow_fts5_probe;`);
    await db.execAsync(`RELEASE SAVEPOINT morrow_fts5_probe;`);
    return true;
  } catch (err) {
    try {
      await db.execAsync(`ROLLBACK TO SAVEPOINT morrow_fts5_probe;`);
      await db.execAsync(`RELEASE SAVEPOINT morrow_fts5_probe;`);
    } catch {
      // Ignore savepoint cleanup error if probe ran outside a transaction
    }
    logger.warn('SQLite FTS5 unavailable; falling back to indexed LIKE search.', {
      reason: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Initializes `memory_items_fts` and sync triggers safely if FTS5 is supported.
 * Never throws when FTS5 is unavailable or fails initialization; records capability
 * state accurately in the per-executor cache.
 */
export async function initializeOptionalFts5(db: DbExecutor): Promise<boolean> {
  const supported = await probeFts5Support(db);
  if (!supported) {
    fts5AvailabilityCache.set(db, false);
    return false;
  }

  try {
    await db.execAsync(`SAVEPOINT morrow_fts5_init;`);
    for (const stmt of MEMORY_ITEMS_FTS_DDL) {
      await db.execAsync(stmt);
    }
    await db.execAsync(`RELEASE SAVEPOINT morrow_fts5_init;`);
    fts5AvailabilityCache.set(db, true);
    return true;
  } catch (err) {
    try {
      await db.execAsync(`ROLLBACK TO SAVEPOINT morrow_fts5_init;`);
      await db.execAsync(`RELEASE SAVEPOINT morrow_fts5_init;`);
    } catch {
      // Ignore savepoint cleanup error
    }
    logger.warn('SQLite FTS5 initialization failed; using LIKE fallback.', {
      reason: err instanceof Error ? err.message : String(err),
    });
    fts5AvailabilityCache.set(db, false);
    return false;
  }
}

/**
 * Returns cached FTS5 availability for the connection, checking `sqlite_master`
 * once if not yet cached. Never re-attempts failed DDL initialization.
 */
export async function isFts5Available(db: DbExecutor): Promise<boolean> {
  const cached = fts5AvailabilityCache.get(db);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const row = await db.getFirstAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'memory_items_fts' LIMIT 1;`
    );
    const available = Boolean(row?.name);
    fts5AvailabilityCache.set(db, available);
    return available;
  } catch {
    fts5AvailabilityCache.set(db, false);
    return false;
  }
}

/**
 * Clears cached FTS5 capability for a DbExecutor (useful in tests that simulate
 * fallback or rebuild connections).
 */
export function resetFts5AvailabilityCache(db: DbExecutor): void {
  fts5AvailabilityCache.delete(db);
}

/**
 * Sanitizes free-form user search text into safe quoted FTS5 prefix tokens.
 * Prevents `fts5: syntax error` on operators (`AND`, `OR`, `NEAR`, `:`, `-`, `*`, quotes).
 */
export function sanitizeFts5Query(rawQuery: string): string {
  const trimmed = rawQuery.trim();
  if (!trimmed) return '';

  // Extract Unicode letters and numbers, splitting on whitespace and punctuation.
  const tokens = trimmed.match(/[\p{L}\p{N}_]+/gu) ?? [];
  if (tokens.length === 0) return '';

  return tokens.map((token) => `"${token.replace(/"/g, '')}"*`).join(' ');
}

/**
 * Executes a user-scoped approved memory search using FTS5 when available,
 * automatically falling back to indexed `LOWER(...) LIKE` when FTS5 is absent,
 * when the sanitized query has no FTS tokens, or if MATCH raises a runtime error.
 */
export async function searchApprovedMemoryItems(
  db: DbExecutor,
  params: { userId: string; query: string; limit?: number }
): Promise<MemoryItem[]> {
  const trimmed = params.query.trim();
  if (!trimmed) return [];

  const limit = Math.max(1, Math.min(200, params.limit ?? 50));
  const ftsEnabled = await isFts5Available(db);
  const ftsQuery = ftsEnabled ? sanitizeFts5Query(trimmed) : '';

  if (ftsEnabled && ftsQuery) {
    try {
      return await db.getAllAsync<MemoryItem>(
        `SELECT m.*
         FROM memory_items_fts fts
         INNER JOIN memory_items m ON m.id = fts.item_id
         WHERE memory_items_fts MATCH ?
           AND m.user_id = ?
           AND m.deleted_at IS NULL
           AND m.review_status = 'approved'
         ORDER BY bm25(memory_items_fts), m.occurred_at DESC, m.created_at DESC
         LIMIT ?;`,
        ftsQuery,
        params.userId,
        limit
      );
    } catch (err) {
      logger.warn('FTS5 MATCH failed; falling back to LIKE search.', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const term = `%${trimmed.toLowerCase()}%`;
  return db.getAllAsync<MemoryItem>(
    `SELECT *
     FROM memory_items
     WHERE user_id = ?
       AND deleted_at IS NULL
       AND review_status = 'approved'
       AND (
         LOWER(title) LIKE ?
         OR LOWER(body) LIKE ?
         OR LOWER(tags_json) LIKE ?
       )
     ORDER BY occurred_at DESC, created_at DESC
     LIMIT ?;`,
    params.userId,
    term,
    term,
    term,
    limit
  );
}
