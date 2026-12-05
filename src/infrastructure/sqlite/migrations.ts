export interface SqliteMigration {
  version: number;
  name: string;
  statements: string[];
}

export const SQLITE_MIGRATIONS: SqliteMigration[] = [
  {
    version: 1,
    name: 'initial_schema',
    statements: [
      `PRAGMA foreign_keys = ON;`,
      `CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY NOT NULL,
        display_name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT 'UTC',
        locale TEXT NOT NULL DEFAULT 'en-US',
        work_type TEXT NOT NULL DEFAULT 'developer',
        working_style TEXT NOT NULL DEFAULT 'deep_focus',
        daily_target_minutes INTEGER,
        theme_preference TEXT NOT NULL DEFAULT 'system',
        week_starts_on INTEGER NOT NULL DEFAULT 1,
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        project_type TEXT NOT NULL DEFAULT 'client',
        color TEXT NOT NULL DEFAULT 'olive',
        status TEXT NOT NULL DEFAULT 'active',
        archived_at TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_projects_user_status ON projects (user_id, status, updated_at DESC);`,
      `CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        activity_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed',
        source TEXT NOT NULL DEFAULT 'quick_note',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_activities_user_date ON activities (user_id, activity_date DESC, created_at DESC);`,
      `CREATE INDEX IF NOT EXISTS idx_activities_user_project ON activities (user_id, project_id);`,
      `CREATE TABLE IF NOT EXISTS time_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT,
        ended_at TEXT,
        paused_at TEXT,
        accumulated_paused_seconds INTEGER NOT NULL DEFAULT 0,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        clock_anomaly INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_timer_per_user
        ON time_sessions (user_id)
        WHERE status IN ('running', 'paused') AND deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_time_sessions_activity ON time_sessions (user_id, activity_id);`,
      `CREATE TABLE IF NOT EXISTS daily_notes (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        note_date TEXT NOT NULL,
        went_well TEXT NOT NULL DEFAULT '',
        needs_attention TEXT NOT NULL DEFAULT '',
        general_note TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_notes_user_date
        ON daily_notes (user_id, note_date)
        WHERE deleted_at IS NULL;`,
      `CREATE TABLE IF NOT EXISTS saved_reports (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        report_type TEXT NOT NULL,
        title TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        generated_content TEXT NOT NULL,
        edited_content TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        local_time TEXT NOT NULL,
        quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
        quiet_start TEXT NOT NULL DEFAULT '22:00',
        quiet_end TEXT NOT NULL DEFAULT '08:00',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_user_type ON reminders (user_id, type);`,
      `CREATE TABLE IF NOT EXISTS sync_metadata (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL UNIQUE,
        last_sync_at TEXT,
        sync_cursor TEXT,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS sync_outbox (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_retry_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        last_error TEXT,
        created_at TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_sync_outbox_pending ON sync_outbox (user_id, status, next_retry_at);`,
      `CREATE TABLE IF NOT EXISTS sync_conflicts (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        local_payload_json TEXT NOT NULL,
        server_payload_json TEXT NOT NULL,
        detected_at TEXT NOT NULL,
        resolved_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS recent_searches (
        query TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        searched_at TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: 'recent_searches_user_scoped_pk',
    statements: [
      `CREATE TABLE IF NOT EXISTS recent_searches_v2 (
        user_id TEXT NOT NULL,
        query TEXT NOT NULL,
        searched_at TEXT NOT NULL,
        PRIMARY KEY (user_id, query)
      );`,
      `INSERT OR IGNORE INTO recent_searches_v2 (user_id, query, searched_at)
       SELECT user_id, query, searched_at FROM recent_searches;`,
      `DROP TABLE IF EXISTS recent_searches;`,
      `ALTER TABLE recent_searches_v2 RENAME TO recent_searches;`,
    ],
  },
  {
    version: 3,
    name: 'performance_indexes',
    statements: [
      `CREATE INDEX IF NOT EXISTS idx_activities_user_active_date
        ON activities (user_id, activity_date DESC, created_at DESC)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_time_sessions_user_status
        ON time_sessions (user_id, status, deleted_at);`,
      `CREATE INDEX IF NOT EXISTS idx_daily_notes_user_active
        ON daily_notes (user_id, note_date DESC)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_saved_reports_user_active
        ON saved_reports (user_id, updated_at DESC)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_sync_conflicts_user_unresolved
        ON sync_conflicts (user_id, detected_at DESC)
        WHERE resolved_at IS NULL;`,
    ],
  },
];
