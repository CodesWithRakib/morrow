import { DatabaseSync } from 'node:sqlite';
import { createTransactionQueue, type DbExecutor } from '@/infrastructure/sqlite/database';

function sanitizeBindParams(params: unknown[]): (string | number | bigint | Uint8Array | null)[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p as string | number | bigint | Uint8Array;
  });
}

export function createInMemorySqliteExecutor(): DbExecutor {
  const db = new DatabaseSync(':memory:');
  const enqueueTx = createTransactionQueue();

  return {
    async execAsync(source: string): Promise<void> {
      db.exec(source);
    },
    async runAsync(source: string, ...params: unknown[]) {
      const stmt = db.prepare(source);
      const res = stmt.run(...sanitizeBindParams(params));
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowId: Number(res.lastInsertRowid ?? 0),
      };
    },
    async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
      const stmt = db.prepare(source);
      return stmt.all(...sanitizeBindParams(params)) as T[];
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
      const stmt = db.prepare(source);
      const row = stmt.get(...sanitizeBindParams(params));
      return (row as T | undefined) ?? null;
    },
    withTransactionAsync(task: () => Promise<void>): Promise<void> {
      return enqueueTx(async () => {
        db.exec('BEGIN');
        try {
          await task();
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      });
    },
  };
}
