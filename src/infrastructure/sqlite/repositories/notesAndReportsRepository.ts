import type {
  DailyNote,
  ReminderPreference,
  ReminderType,
  ReportType,
  SavedReport,
  SyncConflict,
} from '@/domain/entities';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { enqueueOutboxMutation } from '@/infrastructure/sqlite/repositories/outboxHelper';
import { generateUuid } from '@/shared/utils/uuid';

export const dailyNoteRepository = {
  async getByDate(userId: string, noteDate: string): Promise<DailyNote | null> {
    const db = await getDatabase();
    return db.getFirstAsync<DailyNote>(
      `SELECT * FROM daily_notes WHERE user_id = ? AND note_date = ? AND deleted_at IS NULL;`,
      userId,
      noteDate
    );
  },

  async listAll(userId: string): Promise<DailyNote[]> {
    const db = await getDatabase();
    return db.getAllAsync<DailyNote>(
      `SELECT * FROM daily_notes WHERE user_id = ? AND deleted_at IS NULL ORDER BY note_date DESC;`,
      userId
    );
  },

  async search(userId: string, query: string, limit: number = 50): Promise<DailyNote[]> {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    const term = `%${trimmed}%`;
    const db = await getDatabase();
    return db.getAllAsync<DailyNote>(
      `SELECT * FROM daily_notes
       WHERE user_id = ? AND deleted_at IS NULL
         AND (LOWER(went_well) LIKE ? OR LOWER(needs_attention) LIKE ? OR LOWER(general_note) LIKE ?)
       ORDER BY note_date DESC
       LIMIT ?;`,
      userId,
      term,
      term,
      term,
      limit
    );
  },

  async upsert(
    userId: string,
    input: {
      noteDate: string;
      wentWell: string;
      needsAttention: string;
      generalNote: string;
    }
  ): Promise<DailyNote> {
    const db = await getDatabase();
    let resultNote!: DailyNote;

    await db.withTransactionAsync(async () => {
      const existing = await db.getFirstAsync<DailyNote>(
        `SELECT * FROM daily_notes WHERE user_id = ? AND note_date = ? AND deleted_at IS NULL;`,
        userId,
        input.noteDate
      );
      const now = new Date().toISOString();

      if (existing) {
        const updated: DailyNote = {
          ...existing,
          went_well: input.wentWell,
          needs_attention: input.needsAttention,
          general_note: input.generalNote,
          version: existing.version + 1,
          updated_at: now,
        };
        await db.runAsync(
          `UPDATE daily_notes SET
            went_well = ?, needs_attention = ?, general_note = ?, version = ?, updated_at = ?
           WHERE id = ? AND user_id = ?;`,
          updated.went_well,
          updated.needs_attention,
          updated.general_note,
          updated.version,
          updated.updated_at,
          updated.id,
          userId
        );
        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'daily_notes',
          entityId: updated.id,
          operation: 'upsert',
          payload: updated,
        });
        resultNote = updated;
        return;
      }

      const created: DailyNote = {
        id: generateUuid(),
        user_id: userId,
        note_date: input.noteDate,
        went_well: input.wentWell,
        needs_attention: input.needsAttention,
        general_note: input.generalNote,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };

      await db.runAsync(
        `INSERT INTO daily_notes (
          id, user_id, note_date, went_well, needs_attention, general_note,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
        created.id,
        created.user_id,
        created.note_date,
        created.went_well,
        created.needs_attention,
        created.general_note,
        created.version,
        created.created_at,
        created.updated_at
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'daily_notes',
        entityId: created.id,
        operation: 'upsert',
        payload: created,
      });
      resultNote = created;
    });

    return resultNote;
  },
};

export const savedReportRepository = {
  async listAll(userId: string): Promise<SavedReport[]> {
    const db = await getDatabase();
    return db.getAllAsync<SavedReport>(
      `SELECT * FROM saved_reports WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC;`,
      userId
    );
  },

  async search(userId: string, query: string, limit: number = 50): Promise<SavedReport[]> {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    const term = `%${trimmed}%`;
    const db = await getDatabase();
    return db.getAllAsync<SavedReport>(
      `SELECT * FROM saved_reports
       WHERE user_id = ? AND deleted_at IS NULL
         AND (LOWER(title) LIKE ? OR LOWER(edited_content) LIKE ?)
       ORDER BY updated_at DESC
       LIMIT ?;`,
      userId,
      term,
      term,
      limit
    );
  },

  async save(
    userId: string,
    input: {
      id?: string;
      reportType: ReportType;
      title: string;
      startDate: string;
      endDate: string;
      projectId?: string | null;
      generatedContent: string;
      editedContent: string;
    }
  ): Promise<SavedReport> {
    const db = await getDatabase();
    const now = new Date().toISOString();

    if (input.id) {
      const existing = await db.getFirstAsync<SavedReport>(
        `SELECT * FROM saved_reports WHERE id = ? AND user_id = ? AND deleted_at IS NULL;`,
        input.id,
        userId
      );
      if (existing) {
        const updated: SavedReport = {
          ...existing,
          title: input.title.trim(),
          edited_content: input.editedContent,
          version: existing.version + 1,
          updated_at: now,
        };
        await db.withTransactionAsync(async () => {
          await db.runAsync(
            `UPDATE saved_reports SET title = ?, edited_content = ?, version = ?, updated_at = ?
             WHERE id = ? AND user_id = ?;`,
            updated.title,
            updated.edited_content,
            updated.version,
            updated.updated_at,
            updated.id,
            userId
          );
          await enqueueOutboxMutation(db, {
            userId,
            entityType: 'saved_reports',
            entityId: updated.id,
            operation: 'upsert',
            payload: updated,
          });
        });
        return updated;
      }
    }

    const created: SavedReport = {
      id: generateUuid(),
      user_id: userId,
      report_type: input.reportType,
      title: input.title.trim(),
      start_date: input.startDate,
      end_date: input.endDate,
      project_id: input.projectId ?? null,
      generated_content: input.generatedContent,
      edited_content: input.editedContent,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO saved_reports (
          id, user_id, report_type, title, start_date, end_date, project_id,
          generated_content, edited_content, version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
        created.id,
        created.user_id,
        created.report_type,
        created.title,
        created.start_date,
        created.end_date,
        created.project_id,
        created.generated_content,
        created.edited_content,
        created.version,
        created.created_at,
        created.updated_at
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'saved_reports',
        entityId: created.id,
        operation: 'upsert',
        payload: created,
      });
    });

    return created;
  },
};

interface ReminderRow extends Omit<ReminderPreference, 'enabled' | 'quiet_hours_enabled'> {
  enabled: number;
  quiet_hours_enabled: number;
}

export const reminderRepository = {
  async list(userId: string): Promise<ReminderPreference[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ReminderRow>(
      `SELECT * FROM reminders WHERE user_id = ? ORDER BY type ASC;`,
      userId
    );
    return rows.map((r) => ({
      ...r,
      enabled: r.enabled === 1,
      quiet_hours_enabled: r.quiet_hours_enabled === 1,
    }));
  },

  async upsertQuietHoursAll(
    userId: string,
    patch: Partial<Pick<ReminderPreference, 'quiet_hours_enabled' | 'quiet_start' | 'quiet_end'>>
  ): Promise<ReminderPreference[]> {
    const types: ReminderType[] = ['daily_log', 'pending_work'];
    const db = await getDatabase();

    await db.withTransactionAsync(async () => {
      const now = new Date().toISOString();
      for (const type of types) {
        const existingRow = await db.getFirstAsync<ReminderRow>(
          `SELECT * FROM reminders WHERE user_id = ? AND type = ?;`,
          userId,
          type
        );
        const existing: ReminderPreference | undefined = existingRow
          ? {
              ...existingRow,
              enabled: existingRow.enabled === 1,
              quiet_hours_enabled: existingRow.quiet_hours_enabled === 1,
            }
          : undefined;

        const next: ReminderPreference = existing
          ? {
              ...existing,
              ...patch,
              version: existing.version + 1,
              updated_at: now,
            }
          : {
              id: generateUuid(),
              user_id: userId,
              type,
              enabled: false,
              local_time: type === 'daily_log' ? '18:00' : '20:00',
              quiet_hours_enabled: patch.quiet_hours_enabled ?? false,
              quiet_start: patch.quiet_start ?? '22:00',
              quiet_end: patch.quiet_end ?? '08:00',
              version: 1,
              created_at: now,
              updated_at: now,
            };

        if (existing) {
          await db.runAsync(
            `UPDATE reminders SET
              enabled = ?, local_time = ?, quiet_hours_enabled = ?,
              quiet_start = ?, quiet_end = ?, version = ?, updated_at = ?
             WHERE id = ? AND user_id = ?;`,
            next.enabled ? 1 : 0,
            next.local_time,
            next.quiet_hours_enabled ? 1 : 0,
            next.quiet_start,
            next.quiet_end,
            next.version,
            next.updated_at,
            next.id,
            userId
          );
        } else {
          await db.runAsync(
            `INSERT INTO reminders (
              id, user_id, type, enabled, local_time, quiet_hours_enabled,
              quiet_start, quiet_end, version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            next.id,
            next.user_id,
            next.type,
            next.enabled ? 1 : 0,
            next.local_time,
            next.quiet_hours_enabled ? 1 : 0,
            next.quiet_start,
            next.quiet_end,
            next.version,
            next.created_at,
            next.updated_at
          );
        }

        await enqueueOutboxMutation(db, {
          userId,
          entityType: 'reminders',
          entityId: next.id,
          operation: 'upsert',
          payload: next,
        });
      }
    });

    return this.list(userId);
  },

  async upsert(
    userId: string,
    type: ReminderType,
    patch: Partial<
      Pick<
        ReminderPreference,
        'enabled' | 'local_time' | 'quiet_hours_enabled' | 'quiet_start' | 'quiet_end'
      >
    >
  ): Promise<ReminderPreference> {
    const db = await getDatabase();
    let next!: ReminderPreference;

    await db.withTransactionAsync(async () => {
      const existingRow = await db.getFirstAsync<ReminderRow>(
        `SELECT * FROM reminders WHERE user_id = ? AND type = ?;`,
        userId,
        type
      );
      const existing: ReminderPreference | undefined = existingRow
        ? {
            ...existingRow,
            enabled: existingRow.enabled === 1,
            quiet_hours_enabled: existingRow.quiet_hours_enabled === 1,
          }
        : undefined;
      const now = new Date().toISOString();

      next = existing
        ? {
            ...existing,
            ...patch,
            version: existing.version + 1,
            updated_at: now,
          }
        : {
            id: generateUuid(),
            user_id: userId,
            type,
            enabled: patch.enabled ?? false,
            local_time: patch.local_time ?? (type === 'daily_log' ? '18:00' : '20:00'),
            quiet_hours_enabled: patch.quiet_hours_enabled ?? false,
            quiet_start: patch.quiet_start ?? '22:00',
            quiet_end: patch.quiet_end ?? '08:00',
            version: 1,
            created_at: now,
            updated_at: now,
          };

      if (existing) {
        await db.runAsync(
          `UPDATE reminders SET
            enabled = ?, local_time = ?, quiet_hours_enabled = ?,
            quiet_start = ?, quiet_end = ?, version = ?, updated_at = ?
           WHERE id = ? AND user_id = ?;`,
          next.enabled ? 1 : 0,
          next.local_time,
          next.quiet_hours_enabled ? 1 : 0,
          next.quiet_start,
          next.quiet_end,
          next.version,
          next.updated_at,
          next.id,
          userId
        );
      } else {
        await db.runAsync(
          `INSERT INTO reminders (
            id, user_id, type, enabled, local_time, quiet_hours_enabled,
            quiet_start, quiet_end, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          next.id,
          next.user_id,
          next.type,
          next.enabled ? 1 : 0,
          next.local_time,
          next.quiet_hours_enabled ? 1 : 0,
          next.quiet_start,
          next.quiet_end,
          next.version,
          next.created_at,
          next.updated_at
        );
      }
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'reminders',
        entityId: next.id,
        operation: 'upsert',
        payload: next,
      });
    });

    return next;
  },
};

export const searchAndSyncRepository = {
  async getRecentSearches(userId: string): Promise<string[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ query: string }>(
      `SELECT query FROM recent_searches WHERE user_id = ? ORDER BY searched_at DESC LIMIT 8;`,
      userId
    );
    return rows.map((r) => r.query);
  },

  async saveRecentSearch(userId: string, query: string): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) return;
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR REPLACE INTO recent_searches (query, user_id, searched_at) VALUES (?, ?, ?);`,
      trimmed,
      userId,
      new Date().toISOString()
    );
  },

  async clearRecentSearches(userId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM recent_searches WHERE user_id = ?;`, userId);
  },

  async listConflicts(userId: string): Promise<SyncConflict[]> {
    const db = await getDatabase();
    return db.getAllAsync<SyncConflict>(
      `SELECT * FROM sync_conflicts WHERE user_id = ? AND resolved_at IS NULL ORDER BY detected_at DESC;`,
      userId
    );
  },

  async getOutboxCount(userId: string): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');`,
      userId
    );
    return Number(row?.cnt ?? 0);
  },
};
