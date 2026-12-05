import type { DbExecutor } from '@/infrastructure/sqlite/database';
import { initializeOptionalFts5 } from '@/infrastructure/sqlite/fts5';

export interface SqliteMigration {
  version: number;
  name: string;
  statements: string[];
  apply?: (db: DbExecutor) => Promise<void>;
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
  {
    version: 4,
    name: 'work_memory_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS memory_sources (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        source_type TEXT NOT NULL
          CHECK (source_type IN ('manual', 'timer', 'voice', 'link', 'document', 'ai_smart_capture', 'github_import')),
        external_id TEXT,
        content_hash TEXT,
        source_url TEXT CHECK (source_url IS NULL OR length(source_url) <= 2000),
        raw_text TEXT NOT NULL DEFAULT '' CHECK (length(raw_text) <= 20000),
        metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (length(metadata_json) <= 16384),
        captured_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_sources_user_dedup
        ON memory_sources (user_id, source_type, external_id)
        WHERE external_id IS NOT NULL AND deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_memory_sources_user_hash
        ON memory_sources (user_id, source_type, content_hash)
        WHERE content_hash IS NOT NULL AND deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_memory_sources_user_updated
        ON memory_sources (user_id, updated_at);`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_sources_owner_ins
        BEFORE INSERT ON memory_sources
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
        END;`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_sources_owner_upd
        BEFORE UPDATE ON memory_sources
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
        END;`,

      `CREATE TABLE IF NOT EXISTS memory_items (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        activity_id TEXT REFERENCES activities(id) ON DELETE SET NULL,
        time_session_id TEXT REFERENCES time_sessions(id) ON DELETE SET NULL,
        daily_note_id TEXT REFERENCES daily_notes(id) ON DELETE SET NULL,
        source_id TEXT REFERENCES memory_sources(id) ON DELETE SET NULL,
        kind TEXT NOT NULL
          CHECK (kind IN ('note', 'decision', 'blocker', 'learning', 'next_step', 'resource')),
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
        body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 8000),
        status TEXT NOT NULL DEFAULT 'active'
          CHECK (status IN ('active', 'resolved', 'completed', 'archived')),
        review_status TEXT NOT NULL DEFAULT 'approved'
          CHECK (review_status IN ('approved', 'draft', 'rejected')),
        importance TEXT NOT NULL DEFAULT 'normal'
          CHECK (importance IN ('low', 'normal', 'high')),
        resource_url TEXT CHECK (resource_url IS NULL OR length(resource_url) <= 2000),
        tags_json TEXT NOT NULL DEFAULT '[]',
        metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (length(metadata_json) <= 16384),
        memory_date TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        resolved_at TEXT,
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        CHECK (
          (kind IN ('note', 'decision', 'learning', 'resource') AND status IN ('active', 'archived')) OR
          (kind = 'blocker' AND status IN ('active', 'resolved', 'archived')) OR
          (kind = 'next_step' AND status IN ('active', 'completed', 'archived'))
        ),
        CHECK (
          (status = 'active' AND resolved_at IS NULL) OR
          (status IN ('resolved', 'completed') AND resolved_at IS NOT NULL) OR
          (status = 'archived')
        )
      );`,
      `CREATE INDEX IF NOT EXISTS idx_memory_items_user_active_date
        ON memory_items (user_id, memory_date DESC, occurred_at DESC)
        WHERE deleted_at IS NULL AND review_status = 'approved';`,
      `CREATE INDEX IF NOT EXISTS idx_memory_items_user_project_kind
        ON memory_items (user_id, project_id, kind, status, occurred_at DESC)
        WHERE deleted_at IS NULL AND review_status = 'approved';`,
      `CREATE INDEX IF NOT EXISTS idx_memory_items_user_activity
        ON memory_items (user_id, activity_id)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_memory_items_user_drafts
        ON memory_items (user_id, review_status, created_at DESC)
        WHERE deleted_at IS NULL AND review_status = 'draft';`,
      `CREATE INDEX IF NOT EXISTS idx_memory_items_user_updated
        ON memory_items (user_id, updated_at);`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_items_owner_ins
        BEFORE INSERT ON memory_items
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: activity_id belongs to another user')
          WHERE NEW.activity_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM activities WHERE id = NEW.activity_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: time_session_id belongs to another user')
          WHERE NEW.time_session_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM time_sessions WHERE id = NEW.time_session_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: daily_note_id belongs to another user')
          WHERE NEW.daily_note_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM daily_notes WHERE id = NEW.daily_note_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: source_id belongs to another user')
          WHERE NEW.source_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM memory_sources WHERE id = NEW.source_id AND user_id = NEW.user_id);
        END;`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_items_owner_upd
        BEFORE UPDATE ON memory_items
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: activity_id belongs to another user')
          WHERE NEW.activity_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM activities WHERE id = NEW.activity_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: time_session_id belongs to another user')
          WHERE NEW.time_session_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM time_sessions WHERE id = NEW.time_session_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: daily_note_id belongs to another user')
          WHERE NEW.daily_note_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM daily_notes WHERE id = NEW.daily_note_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: source_id belongs to another user')
          WHERE NEW.source_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM memory_sources WHERE id = NEW.source_id AND user_id = NEW.user_id);
        END;`,

      `CREATE TABLE IF NOT EXISTS memory_relations (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        from_memory_id TEXT NOT NULL REFERENCES memory_items(id) ON DELETE CASCADE,
        to_memory_id TEXT REFERENCES memory_items(id) ON DELETE CASCADE,
        to_activity_id TEXT REFERENCES activities(id) ON DELETE CASCADE,
        relation_type TEXT NOT NULL
          CHECK (relation_type IN ('resolves', 'blocks', 'relates_to', 'derived_from', 'supersedes', 'follows_up', 'evidences')),
        note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 300),
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        CHECK ((to_memory_id IS NOT NULL AND to_activity_id IS NULL) OR (to_memory_id IS NULL AND to_activity_id IS NOT NULL)),
        CHECK (to_memory_id IS NULL OR from_memory_id <> to_memory_id)
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_relations_unique_mem
        ON memory_relations (user_id, from_memory_id, to_memory_id, relation_type)
        WHERE to_memory_id IS NOT NULL AND deleted_at IS NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_relations_unique_act
        ON memory_relations (user_id, from_memory_id, to_activity_id, relation_type)
        WHERE to_activity_id IS NOT NULL AND deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_memory_relations_to_mem
        ON memory_relations (user_id, to_memory_id)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_memory_relations_user_updated
        ON memory_relations (user_id, updated_at);`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_relations_owner_ins
        BEFORE INSERT ON memory_relations
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: from_memory_id belongs to another user')
          WHERE NOT EXISTS (SELECT 1 FROM memory_items WHERE id = NEW.from_memory_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: to_memory_id belongs to another user')
          WHERE NEW.to_memory_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM memory_items WHERE id = NEW.to_memory_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: to_activity_id belongs to another user')
          WHERE NEW.to_activity_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM activities WHERE id = NEW.to_activity_id AND user_id = NEW.user_id);
        END;`,
      `CREATE TRIGGER IF NOT EXISTS trg_memory_relations_owner_upd
        BEFORE UPDATE ON memory_relations
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: from_memory_id belongs to another user')
          WHERE NOT EXISTS (SELECT 1 FROM memory_items WHERE id = NEW.from_memory_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: to_memory_id belongs to another user')
          WHERE NEW.to_memory_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM memory_items WHERE id = NEW.to_memory_id AND user_id = NEW.user_id);
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: to_activity_id belongs to another user')
          WHERE NEW.to_activity_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM activities WHERE id = NEW.to_activity_id AND user_id = NEW.user_id);
        END;`,

      `CREATE TABLE IF NOT EXISTS ai_artifacts (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        artifact_type TEXT NOT NULL
          CHECK (artifact_type IN ('project_summary', 'ask_answer', 'smart_capture_preview')),
        prompt_text TEXT NOT NULL DEFAULT '' CHECK (length(prompt_text) <= 2000),
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
        content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 16000),
        citations_json TEXT NOT NULL DEFAULT '[]',
        source_snapshot_at TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('draft', 'saved', 'dismissed')),
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_ai_artifacts_user_project
        ON ai_artifacts (user_id, project_id, artifact_type, created_at DESC)
        WHERE deleted_at IS NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_ai_artifacts_user_updated
        ON ai_artifacts (user_id, updated_at);`,
      `CREATE TRIGGER IF NOT EXISTS trg_ai_artifacts_owner_ins
        BEFORE INSERT ON ai_artifacts
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
        END;`,
      `CREATE TRIGGER IF NOT EXISTS trg_ai_artifacts_owner_upd
        BEFORE UPDATE ON ai_artifacts
        FOR EACH ROW
        BEGIN
          SELECT RAISE(ABORT, 'CROSS_USER_REFERENCE: project_id belongs to another user')
          WHERE NEW.project_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id);
        END;`,
    ],
  },
  {
    version: 5,
    name: 'work_memory_search_fts',
    statements: [],
    apply: async (db) => {
      await initializeOptionalFts5(db);
    },
  },
];
