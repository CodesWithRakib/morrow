-- Morrow Supabase Migration 0003: Work Memory Schema
-- Phase 1 / MOR-003: Additive PostgreSQL schema matching local SQLite v4/v5 Work Memory domain.
-- Note: ai_usage_daily is intentionally deferred to the Phase 4 AI Gateway migration.

-- 1. Memory Sources (immutable capture provenance & deduplication)
CREATE TABLE IF NOT EXISTS public.memory_sources (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  source_type text NOT NULL
    CHECK (source_type IN ('manual', 'timer', 'voice', 'link', 'document', 'ai_smart_capture', 'github_import')),
  external_id text,
  content_hash text,
  source_url text CHECK (source_url IS NULL OR char_length(source_url) <= 2000),
  raw_text text NOT NULL DEFAULT '' CHECK (char_length(raw_text) <= 20000),
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata_json) = 'object' AND char_length(metadata_json::text) <= 16384),
  captured_at timestamptz NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_sources_user_dedup
  ON public.memory_sources (user_id, source_type, external_id)
  WHERE external_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_memory_sources_user_hash
  ON public.memory_sources (user_id, source_type, content_hash)
  WHERE content_hash IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_memory_sources_user_updated
  ON public.memory_sources (user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_memory_sources_user_project
  ON public.memory_sources (user_id, project_id, captured_at DESC)
  WHERE deleted_at IS NULL;

-- 2. Memory Items (user-owned structured work memories & reviewable capture drafts)
CREATE TABLE IF NOT EXISTS public.memory_items (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  activity_id uuid REFERENCES public.activities(id) ON DELETE SET NULL,
  time_session_id uuid REFERENCES public.time_sessions(id) ON DELETE SET NULL,
  daily_note_id uuid REFERENCES public.daily_notes(id) ON DELETE SET NULL,
  source_id uuid REFERENCES public.memory_sources(id) ON DELETE SET NULL,
  kind text NOT NULL
    CHECK (kind IN ('note', 'decision', 'blocker', 'learning', 'next_step', 'resource')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 8000),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved', 'completed', 'archived')),
  review_status text NOT NULL DEFAULT 'approved'
    CHECK (review_status IN ('approved', 'draft', 'rejected')),
  importance text NOT NULL DEFAULT 'normal'
    CHECK (importance IN ('low', 'normal', 'high')),
  resource_url text CHECK (resource_url IS NULL OR char_length(resource_url) <= 2000),
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(tags_json) = 'array' AND jsonb_array_length(tags_json) <= 10),
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata_json) = 'object' AND char_length(metadata_json::text) <= 16384),
  memory_date date NOT NULL,
  occurred_at timestamptz NOT NULL,
  resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_memory_items_kind_status CHECK (
    (kind IN ('note', 'decision', 'learning', 'resource') AND status IN ('active', 'archived')) OR
    (kind = 'blocker' AND status IN ('active', 'resolved', 'archived')) OR
    (kind = 'next_step' AND status IN ('active', 'completed', 'archived'))
  ),
  CONSTRAINT chk_memory_items_resolved_at CHECK (
    (status = 'active' AND resolved_at IS NULL) OR
    (status IN ('resolved', 'completed') AND resolved_at IS NOT NULL) OR
    (status = 'archived')
  )
);

CREATE INDEX IF NOT EXISTS idx_memory_items_user_active_date
  ON public.memory_items (user_id, memory_date DESC, occurred_at DESC)
  WHERE deleted_at IS NULL AND review_status = 'approved';

CREATE INDEX IF NOT EXISTS idx_memory_items_user_project_kind
  ON public.memory_items (user_id, project_id, kind, status, occurred_at DESC)
  WHERE deleted_at IS NULL AND review_status = 'approved';

CREATE INDEX IF NOT EXISTS idx_memory_items_user_activity
  ON public.memory_items (user_id, activity_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_memory_items_user_drafts
  ON public.memory_items (user_id, review_status, created_at DESC)
  WHERE deleted_at IS NULL AND review_status = 'draft';

CREATE INDEX IF NOT EXISTS idx_memory_items_user_updated
  ON public.memory_items (user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_memory_items_fts_gin
  ON public.memory_items
  USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(body, '')))
  WHERE deleted_at IS NULL AND review_status = 'approved';

-- 3. Memory Relations (directed links between memory items or to activities)
CREATE TABLE IF NOT EXISTS public.memory_relations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_memory_id uuid NOT NULL REFERENCES public.memory_items(id) ON DELETE CASCADE,
  to_memory_id uuid REFERENCES public.memory_items(id) ON DELETE CASCADE,
  to_activity_id uuid REFERENCES public.activities(id) ON DELETE CASCADE,
  relation_type text NOT NULL
    CHECK (relation_type IN ('resolves', 'blocks', 'relates_to', 'derived_from', 'supersedes', 'follows_up', 'evidences')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT chk_memory_relations_target_xor CHECK (
    (to_memory_id IS NOT NULL AND to_activity_id IS NULL) OR
    (to_memory_id IS NULL AND to_activity_id IS NOT NULL)
  ),
  CONSTRAINT chk_memory_relations_no_self_loop CHECK (
    to_memory_id IS NULL OR from_memory_id <> to_memory_id
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_relations_unique_mem
  ON public.memory_relations (user_id, from_memory_id, to_memory_id, relation_type)
  WHERE to_memory_id IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_relations_unique_act
  ON public.memory_relations (user_id, from_memory_id, to_activity_id, relation_type)
  WHERE to_activity_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_memory_relations_to_mem
  ON public.memory_relations (user_id, to_memory_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_memory_relations_user_updated
  ON public.memory_relations (user_id, updated_at);

-- 4. AI Artifacts (saved summaries & answers kept separate from user memory_items)
CREATE TABLE IF NOT EXISTS public.ai_artifacts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  artifact_type text NOT NULL
    CHECK (artifact_type IN ('project_summary', 'ask_answer', 'smart_capture_preview')),
  prompt_text text NOT NULL DEFAULT '' CHECK (char_length(prompt_text) <= 2000),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 16000),
  citations_json jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(citations_json) = 'array' AND char_length(citations_json::text) <= 32768),
  source_snapshot_at timestamptz NOT NULL,
  provider text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'saved' CHECK (status IN ('draft', 'saved', 'dismissed')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_ai_artifacts_user_project
  ON public.ai_artifacts (user_id, project_id, artifact_type, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ai_artifacts_user_updated
  ON public.ai_artifacts (user_id, updated_at);
