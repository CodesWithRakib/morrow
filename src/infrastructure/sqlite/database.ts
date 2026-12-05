import * as SQLite from 'expo-sqlite';
import { SQLITE_MIGRATIONS } from '@/infrastructure/sqlite/migrations';

export interface DbExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]>;
  getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

let dbPromise: Promise<DbExecutor> | null = null;
let overrideDb: DbExecutor | null = null;

export function createTransactionQueue() {
  let tail: Promise<void> = Promise.resolve();
  return function enqueueTransaction(run: () => Promise<void>): Promise<void> {
    const next = tail.then(run);
    tail = next.catch(() => undefined);
    return next;
  };
}

/**
 * Allows injecting an in-memory/test SQLite adapter during Jest integration tests.
 */
export function setTestDatabaseExecutor(executor: DbExecutor | null): void {
  overrideDb = executor;
}

export async function runMigrations(db: DbExecutor): Promise<void> {
  await db.execAsync(`PRAGMA foreign_keys = ON;`);
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL);`
  );
  const applied = await db.getAllAsync<{ version: number }>(
    `SELECT version FROM schema_migrations;`
  );
  const appliedSet = new Set(applied.map((r) => r.version));

  for (const migration of SQLITE_MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;
    await db.withTransactionAsync(async () => {
      for (const stmt of migration.statements) {
        await db.execAsync(stmt);
      }
      if (migration.apply) {
        await migration.apply(db);
      }
      await db.runAsync(
        `INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);`,
        migration.version,
        migration.name,
        new Date().toISOString()
      );
    });
  }
}

export async function getDatabase(): Promise<DbExecutor> {
  if (overrideDb) {
    return overrideDb;
  }
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('morrow.db');
      const enqueueTx = createTransactionQueue();
      const executor: DbExecutor = {
        execAsync: (sql) => db.execAsync(sql),
        runAsync: (sql, ...params) => db.runAsync(sql, ...(params as SQLite.SQLiteBindValue[])),
        getAllAsync: <T>(sql: string, ...params: unknown[]) =>
          db.getAllAsync<T>(sql, ...(params as SQLite.SQLiteBindValue[])),
        getFirstAsync: <T>(sql: string, ...params: unknown[]) =>
          db.getFirstAsync<T>(sql, ...(params as SQLite.SQLiteBindValue[])),
        // expo-sqlite's withTransactionAsync issues BEGIN/COMMIT without mutual exclusion;
        // serialize transactions on the shared connection to avoid nested BEGIN errors.
        withTransactionAsync: (task) => enqueueTx(() => db.withTransactionAsync(task)),
      };
      // Enforce per-connection PRAGMAs on every cold launch (not just initial migration)
      await executor.execAsync(`PRAGMA foreign_keys = ON;`);
      await executor.execAsync(`PRAGMA journal_mode = WAL;`);
      await executor.execAsync(`PRAGMA busy_timeout = 3000;`);
      await runMigrations(executor);
      return executor;
    })();
  }
  return dbPromise;
}
