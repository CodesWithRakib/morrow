-- ============================================================================
-- Morrow Initial PostgreSQL Schema (Supabase)
-- Aligns 1:1 with docs/architecture/04-database-schema.md
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  email text NOT NULL,
  timezone text NOT NULL DEFAULT 'UTC',
  locale text NOT NULL DEFAULT 'en-US',
  work_type text NOT NULL DEFAULT 'developer'
    CHECK (work_type IN ('developer', 'freelancer', 'both', 'other')),
  working_style text NOT NULL DEFAULT 'deep_focus'
    CHECK (working_style IN ('deep_focus', 'client_retainers', 'mixed', 'flexible')),
  daily_target_minutes integer
    CHECK (daily_target_minutes IS NULL OR (daily_target_minutes BETWEEN 0 AND 960)),
  theme_preference text NOT NULL DEFAULT 'system'
    CHECK (theme_preference IN ('system', 'light', 'dark')),
  week_starts_on smallint NOT NULL DEFAULT 1 CHECK (week_starts_on IN (0, 1)),
  onboarding_completed boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Projects
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  project_type text NOT NULL DEFAULT 'client'
    CHECK (project_type IN ('client', 'product', 'internal', 'learning')),
  color text NOT NULL
    CHECK (color IN ('olive', 'clay', 'slate', 'moss', 'ochre', 'plum', 'espresso', 'cobalt')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  archived_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_projects_user_status
  ON public.projects (user_id, status, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_projects_user_updated
  ON public.projects (user_id, updated_at);

-- 3. Activities
CREATE TABLE IF NOT EXISTS public.activities (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
  activity_date date NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'in_progress')),
  source text NOT NULL DEFAULT 'quick_note' CHECK (source IN ('quick_note', 'timer', 'manual')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_activities_user_date
  ON public.activities (user_id, activity_date DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_activities_user_project
  ON public.activities (user_id, project_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_activities_user_updated
  ON public.activities (user_id, updated_at);

-- 4. Time Sessions
CREATE TABLE IF NOT EXISTS public.time_sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('timer', 'manual')),
  status text NOT NULL CHECK (status IN ('running', 'paused', 'completed', 'discarded')),
  started_at timestamptz,
  ended_at timestamptz,
  paused_at timestamptz,
  accumulated_paused_seconds integer NOT NULL DEFAULT 0 CHECK (accumulated_paused_seconds >= 0),
  duration_seconds integer NOT NULL DEFAULT 0
    CHECK (duration_seconds >= 0 AND duration_seconds <= 86400),
  clock_anomaly boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_time_sessions_end_after_start
    CHECK (ended_at IS NULL OR started_at IS NULL OR ended_at >= started_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_timer_per_user
  ON public.time_sessions (user_id)
  WHERE status IN ('running', 'paused') AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_time_sessions_user_activity
  ON public.time_sessions (user_id, activity_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_time_sessions_user_started
  ON public.time_sessions (user_id, started_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_time_sessions_user_updated
  ON public.time_sessions (user_id, updated_at);

-- 5. Daily Notes (Reflections)
CREATE TABLE IF NOT EXISTS public.daily_notes (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_date date NOT NULL,
  went_well text NOT NULL DEFAULT '',
  needs_attention text NOT NULL DEFAULT '',
  general_note text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_notes_user_date
  ON public.daily_notes (user_id, note_date)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_daily_notes_user_updated
  ON public.daily_notes (user_id, updated_at);

-- 6. Saved Reports
CREATE TABLE IF NOT EXISTS public.saved_reports (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_type text NOT NULL CHECK (report_type IN ('daily', 'weekly', 'project', 'custom')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  start_date date NOT NULL,
  end_date date NOT NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  generated_content text NOT NULL,
  edited_content text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_saved_reports_date_range CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_saved_reports_user_updated
  ON public.saved_reports (user_id, updated_at);

-- 7. Reminders
CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('daily_log', 'pending_work')),
  enabled boolean NOT NULL DEFAULT false,
  local_time text NOT NULL CHECK (local_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  quiet_hours_enabled boolean NOT NULL DEFAULT false,
  quiet_start text NOT NULL DEFAULT '22:00' CHECK (quiet_start ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  quiet_end text NOT NULL DEFAULT '08:00' CHECK (quiet_end ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_user_type
  ON public.reminders (user_id, type);

-- 8. Sync Metadata
CREATE TABLE IF NOT EXISTS public.sync_metadata (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  last_sync_at timestamptz,
  sync_cursor text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
