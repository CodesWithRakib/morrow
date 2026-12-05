# Work Memory Domain Model

## 1. Domain Design Philosophy

Morrow’s evolution preserves the existing **Work Ledger & Time Tracking** entities (`projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `profiles`, `reminders`) and introduces a dedicated, normalized **Work Memory** domain alongside them.

### Core Modeling Principles
1. **No Duplicate Sources of Truth:**
   - `activities` and `time_sessions` remain authoritative for **what work occurred** and **how much time was spent**.
   - `memory_items` captures **durable work knowledge** (notes, decisions, blockers, learnings, next steps, resources) without duplicating timer totals or re-implementing time tracking.
   - `daily_notes` remains authoritative for day-level personal reflections (`went_well`, `needs_attention`, `general_note`), while individual reflection threads can optionally link to or spawn `memory_items`.
2. **One Activity → Many Memories (and Standalone Memories):**
   - A single `Activity` (e.g., *"Investigate checkout webhook 500s"*) may produce `0..N` `memory_items` (e.g., 1 `blocker`, 1 `learning`, 1 `decision`, 1 `next_step`, 1 `resource`).
   - A `memory_item` may also exist independently of an `activity` (e.g., a quick `decision` captured directly inside a Project Brain, or a `resource` link saved for a project), with `activity_id` nullable.
3. **Provenance & Draft Isolation:**
   - Every captured or imported item can trace its origin via `memory_sources` (manual input, timer stop prompt, voice recording transcript, URL/document reference, or user-authorized GitHub import).
   - Voice-derived, AI-extracted, or externally imported records enter as `review_status = 'draft'` (or wait in `memory_sources` preview) until explicitly approved by the user (`review_status = 'approved'`). Only `approved` records enter Context Resume, Project Brain authoritative sections, and deterministic reports.
4. **AI Artifacts Stay Separate:**
   - AI-generated summaries, Project Intelligence briefs, and Ask Morrow responses live in `ai_artifacts` and cite source IDs — they never overwrite or masquerade as user-authored `memory_items` or `activities`.

---

## 2. Entity Relationship Overview

```text
profiles (1) ──< projects (N)
   │                │
   │                ├──< activities (N) ──< time_sessions (N)
   │                │         │
   │                │         └──< memory_items (N) >── memory_sources (0..1)
   │                │                   │
   │                │                   ├──< memory_relations (source / target)
   │                │                   └──  (also project_id, time_session_id, daily_note_id)
   │                │
   │                ├──< saved_reports (N)
   │                └──< ai_artifacts (N) ──> (cites memory_items / activities / daily_notes)
   │
   ├──< daily_notes (N)
   └──< reminders (N)
```

---

## 3. Existing Entities (Preserved — No New Tables Required)

These 7 synced user tables + 4 local-only/sync support tables already exist in SQLite v3 (`src/infrastructure/sqlite/migrations.ts`) and Supabase (`supabase/migrations/0001_initial_schema.sql`):

| Table | Role in Work Memory System | Changes Required? |
|---|---|---|
| `profiles` | User identity, `work_type`, `working_style`, `daily_target_minutes`, `theme_preference`, `week_starts_on`, `onboarding_completed`. | **None** for Phase 1. Optional additive AI opt-in preference can live locally in `devicePreferences` or as an additive nullable/boolean profile column later. |
| `projects` | Primary container for **Project Brain** (`name`, `description`, `project_type`, `color`, `status`, `archived_at`). | **None.** Overview metrics and Brain sections are derived from `activities`, `time_sessions`, and `memory_items`. |
| `activities` | Authoritative work log entries (`title`, `description`, `activity_date`, `status`, `source`). Serves as the Work Timeline backbone and optional parent of `0..N` `memory_items`. | **None.** Preserve `source` enum (`'quick_note' \| 'timer' \| 'manual'`). |
| `time_sessions` | Authoritative time intervals (`started_at`, `ended_at`, `duration_seconds`, `status`, `source`). Feeds "Last session" in Context Resume and tracked totals in Project Brain. | **None.** |
| `daily_notes` | Day-level reflection (`went_well`, `needs_attention`, `general_note`). Appears in Work Timeline / Memory search and AI retrieval context. | **None.** |
| `saved_reports` | User-saved and edited deterministic reports. | **None.** |
| `reminders` | Daily log & pending work Android notification schedules + quiet hours. | **None.** |
| `sync_metadata`, `sync_outbox`, `sync_conflicts`, `recent_searches` | Local-only sync & search state. | **No new tables** for sync; `SYNC_ENTITY_ORDER` and `PULL_TABLES` extend to cover the 4 new synced tables. |

---

## 4. New Entities (Genuinely Required)

Only **4 new synced tables** (plus 1 local-only SQLite FTS5 virtual table described in [`database-and-sync-migration-plan.md`](./database-and-sync-migration-plan.md)) are required to deliver the full Work Memory, Capture Provenance, Memory Graph, and Hybrid AI architecture.

---

### Entity 1: `memory_sources`

- **Purpose:** Tracks provenance, raw capture input, external identifiers, and deduplication hashes for voice recordings, timer stop captures, link/doc attachments, AI Smart Capture inputs, and future user-authorized imports (e.g., GitHub). Prevents duplicate imports and preserves original unedited input separately from refined `memory_items`.
- **Status:** **NEW TABLE** (Synced).
- **Primary Key:** `id` (`TEXT` UUIDv4 in SQLite / `uuid` in PostgreSQL).
- **Foreign Keys:**
  - `user_id` → `auth.users(id) ON DELETE CASCADE` (PostgreSQL).
  - `project_id` → `projects(id) ON DELETE SET NULL` (nullable hint of target project).
- **Ownership:** `user_id` (required on every row; RLS enforced).
- **Fields and Types:**

| Field | TypeScript | SQLite | PostgreSQL | Constraints / Notes |
|---|---|---|---|---|
| `id` | `string` | `TEXT PRIMARY KEY NOT NULL` | `uuid PRIMARY KEY` | Client-generated UUIDv4 |
| `user_id` | `string` | `TEXT NOT NULL` | `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Owner |
| `project_id` | `string \| null` | `TEXT REFERENCES projects(id) ON DELETE SET NULL` | `uuid REFERENCES public.projects(id) ON DELETE SET NULL` | Optional context project |
| `source_type` | `MemorySourceType` | `TEXT NOT NULL` | `text NOT NULL CHECK (source_type IN ('manual', 'timer', 'voice', 'link', 'document', 'ai_smart_capture', 'github_import'))` | Origin channel |
| `external_id` | `string \| null` | `TEXT` | `text` | Stable external ID for dedup (e.g., `github:owner/repo#pr-42`, normalized URL, or audio session ID) |
| `content_hash` | `string \| null` | `TEXT` | `text` | SHA-256 hex of normalized payload for secondary dedup |
| `source_url` | `string \| null` | `TEXT` | `text` | Canonical URL if link/GitHub/doc |
| `raw_text` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT '' CHECK (char_length(raw_text) <= 20000)` | Original user text, voice transcript, or imported snippet (never overwritten by AI) |
| `metadata_json` | `string` | `TEXT NOT NULL DEFAULT '{}'` | `jsonb NOT NULL DEFAULT '{}'::jsonb` | Structured metadata (audio duration ms, transcript confidence, GitHub repo/sha, page title, mime type) |
| `captured_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL` | When the source event occurred (UTC ISO-8601) |
| `version` | `number` | `INTEGER NOT NULL DEFAULT 1` | `integer NOT NULL DEFAULT 1 CHECK (version >= 1)` | Optimistic concurrency version |
| `created_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Server-updated on PG via `set_updated_at()` |
| `deleted_at` | `string \| null` | `TEXT` | `timestamptz` | Soft delete tombstone |

- **Indexes:**
  - `idx_memory_sources_user_dedup` (`UNIQUE` partial index): `(user_id, source_type, external_id) WHERE external_id IS NOT NULL AND deleted_at IS NULL`
  - `idx_memory_sources_user_hash`: `(user_id, source_type, content_hash) WHERE content_hash IS NOT NULL AND deleted_at IS NULL`
  - `idx_memory_sources_user_updated`: `(user_id, updated_at)`
- **Soft Delete / Archive Behavior:** Soft delete via `deleted_at`. Deleting a `memory_source` does not delete already-approved `memory_items` (`memory_items.source_id` uses `ON DELETE SET NULL`), preserving user-authored memories.
- **Sync Requirements:** Included in `sync_outbox` and `PULL_TABLES` before `memory_items` (`SYNC_ENTITY_ORDER`). Note: `metadata_json` is serialized JSON string in SQLite and `jsonb` in PostgreSQL; `normalizePayloadForPostgres` parses JSON string to object on push and stringifies on pull.
- **Validation Rules (Zod):** `sourceType` in enum; `rawText` max 20,000 chars; `sourceUrl` valid `http://` or `https://` or `file://` reference if present; `metadataJson` valid JSON object <= 16 KB.

---

### Entity 2: `memory_items`

- **Purpose:** The unified, authoritative Work Memory record representing work notes, decisions, blockers, learnings, next steps, and resources/evidence — whether captured manually, derived at timer stop, reviewed from voice transcription, extracted via Smart Capture, or approved from an import.
- **Status:** **NEW TABLE** (Synced).
- **Primary Key:** `id` (`TEXT` UUIDv4 / `uuid`).
- **Foreign Keys:**
  - `user_id` → `auth.users(id) ON DELETE CASCADE`
  - `project_id` → `projects(id) ON DELETE SET NULL`
  - `activity_id` → `activities(id) ON DELETE SET NULL` (preserves memory even if an activity is hard-cleaned, though Morrow uses soft deletes; app-level soft delete handles cascade rules cleanly)
  - `time_session_id` → `time_sessions(id) ON DELETE SET NULL`
  - `daily_note_id` → `daily_notes(id) ON DELETE SET NULL`
  - `source_id` → `memory_sources(id) ON DELETE SET NULL`
- **Ownership:** `user_id` (required; RLS enforced).
- **Fields and Types:**

| Field | TypeScript | SQLite | PostgreSQL | Constraints / Notes |
|---|---|---|---|---|
| `id` | `string` | `TEXT PRIMARY KEY NOT NULL` | `uuid PRIMARY KEY` | Client-generated UUIDv4 |
| `user_id` | `string` | `TEXT NOT NULL` | `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Owner |
| `project_id` | `string \| null` | `TEXT REFERENCES projects(id) ON DELETE SET NULL` | `uuid REFERENCES public.projects(id) ON DELETE SET NULL` | Nullable (supports personal/cross-project memories) |
| `activity_id` | `string \| null` | `TEXT REFERENCES activities(id) ON DELETE SET NULL` | `uuid REFERENCES public.activities(id) ON DELETE SET NULL` | Links `0..N` memories to a work activity |
| `time_session_id` | `string \| null` | `TEXT REFERENCES time_sessions(id) ON DELETE SET NULL` | `uuid REFERENCES public.time_sessions(id) ON DELETE SET NULL` | Optional link to exact timer/manual session |
| `daily_note_id` | `string \| null` | `TEXT REFERENCES daily_notes(id) ON DELETE SET NULL` | `uuid REFERENCES public.daily_notes(id) ON DELETE SET NULL` | Optional link to a reflection day |
| `source_id` | `string \| null` | `TEXT REFERENCES memory_sources(id) ON DELETE SET NULL` | `uuid REFERENCES public.memory_sources(id) ON DELETE SET NULL` | Provenance record |
| `kind` | `MemoryKind` | `TEXT NOT NULL` | `text NOT NULL CHECK (kind IN ('note', 'decision', 'blocker', 'learning', 'next_step', 'resource'))` | Discriminator across the 6 memory kinds |
| `title` | `string` | `TEXT NOT NULL` | `text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200)` | Concise scannable headline |
| `body` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT '' CHECK (char_length(body) <= 8000)` | Rationale, context, details, or takeaway |
| `status` | `MemoryStatus` | `TEXT NOT NULL DEFAULT 'active'` | `text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'completed', 'archived'))` | Lifecycle per kind (see validation rules) |
| `review_status` | `MemoryReviewStatus` | `TEXT NOT NULL DEFAULT 'approved'` | `text NOT NULL DEFAULT 'approved' CHECK (review_status IN ('approved', 'draft', 'rejected'))` | `draft` for unapproved voice/AI/import extractions; `approved` for authoritative memory |
| `importance` | `MemoryImportance` | `TEXT NOT NULL DEFAULT 'normal'` | `text NOT NULL DEFAULT 'normal' CHECK (importance IN ('low', 'normal', 'high'))` | Supports blocker/decision prominence |
| `resource_url` | `string \| null` | `TEXT` | `text` | Primary URL / file reference (used primarily for `kind = 'resource'`, optional evidence URL for others) |
| `tags_json` | `string` | `TEXT NOT NULL DEFAULT '[]'` | `jsonb NOT NULL DEFAULT '[]'::jsonb` | Lightweight string tags (`string[]`, max 10 tags) |
| `metadata_json` | `string` | `TEXT NOT NULL DEFAULT '{}'` | `jsonb NOT NULL DEFAULT '{}'::jsonb` | Kind-specific optional fields (e.g., `decision_alternatives`, `blocker_owner`, `resource_kind`) |
| `memory_date` | `string` | `TEXT NOT NULL` | `date NOT NULL` | Local `YYYY-MM-DD` date for timeline grouping |
| `occurred_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL` | Exact UTC ISO-8601 timestamp for deterministic sorting |
| `resolved_at` | `string \| null` | `TEXT` | `timestamptz` | Set when `status` transitions to `'resolved'` or `'completed'` |
| `version` | `number` | `INTEGER NOT NULL DEFAULT 1` | `integer NOT NULL DEFAULT 1 CHECK (version >= 1)` | Optimistic concurrency version |
| `created_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Last update timestamp |
| `deleted_at` | `string \| null` | `TEXT` | `timestamptz` | Soft delete tombstone |

- **Indexes:**
  - `idx_memory_items_user_active_date`: `(user_id, memory_date DESC, occurred_at DESC) WHERE deleted_at IS NULL AND review_status = 'approved'`
  - `idx_memory_items_user_project_kind`: `(user_id, project_id, kind, status, occurred_at DESC) WHERE deleted_at IS NULL AND review_status = 'approved'`
  - `idx_memory_items_user_activity`: `(user_id, activity_id) WHERE deleted_at IS NULL`
  - `idx_memory_items_user_drafts`: `(user_id, review_status, created_at DESC) WHERE deleted_at IS NULL AND review_status = 'draft'`
  - `idx_memory_items_user_updated`: `(user_id, updated_at)`
- **Soft Delete / Archive Behavior:**
  - Soft delete sets `deleted_at = UTC now()` and increments `version` (eligible for Undo toast via `restoreDeleted`).
  - Archive sets `status = 'archived'` without `deleted_at` (stays searchable in Memory history, excluded from active Context Resume blockers/next steps).
- **Sync Requirements:** Synced via `sync_outbox` and `PULL_TABLES` after `activities`, `time_sessions`, `daily_notes`, and `memory_sources`.
- **Validation Rules (Zod & Domain):**
  - `title`: trimmed, 1–200 chars.
  - `body`: max 8,000 chars.
  - `memory_date`: `^\d{4}-\d{2}-\d{2}$`.
  - `resource_url`: if non-null, trimmed and validated (`https://`, `http://`, or `file://` / `doc://` ref, max 2,000 chars); required if `kind === 'resource'` and `body` is empty.
  - Kind-to-status semantics:
    - `blocker`: `'active'` (unresolved) → `'resolved'` (sets `resolved_at`) or `'archived'`.
    - `next_step`: `'active'` (pending) → `'completed'` (sets `resolved_at`) or `'archived'`.
    - `decision`: `'active'` → `'archived'` (superseded decisions can link via `memory_relations` `supersedes`).
    - `note`, `learning`, `resource`: `'active'` or `'archived'`.
  - `review_status`: AI/voice/import creation defaults to `'draft'`; manual creation defaults to `'approved'`.

---

### Entity 3: `memory_relations`

- **Purpose:** Captures explicit typed links between memory items (and/or an activity), such as a `decision` resolving a `blocker`, a `next_step` following up a `blocker`, a `decision` superseding an older `decision`, or a `resource` providing evidence for a `decision`.
- **Status:** **NEW TABLE** (Synced).
- **Primary Key:** `id` (`TEXT` UUIDv4 / `uuid`).
- **Foreign Keys:**
  - `user_id` → `auth.users(id) ON DELETE CASCADE`
  - `from_memory_id` → `memory_items(id) ON DELETE CASCADE`
  - `to_memory_id` → `memory_items(id) ON DELETE CASCADE` (nullable only if linking a memory to `to_activity_id`, otherwise required)
  - `to_activity_id` → `activities(id) ON DELETE CASCADE` (nullable)
- **Ownership:** `user_id` (required; RLS enforced + cross-user FK check trigger or app validation ensuring linked records belong to `user_id`).
- **Fields and Types:**

| Field | TypeScript | SQLite | PostgreSQL | Constraints / Notes |
|---|---|---|---|---|
| `id` | `string` | `TEXT PRIMARY KEY NOT NULL` | `uuid PRIMARY KEY` | UUIDv4 |
| `user_id` | `string` | `TEXT NOT NULL` | `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Owner |
| `from_memory_id` | `string` | `TEXT NOT NULL REFERENCES memory_items(id) ON DELETE CASCADE` | `uuid NOT NULL REFERENCES public.memory_items(id) ON DELETE CASCADE` | Source memory node |
| `to_memory_id` | `string \| null` | `TEXT REFERENCES memory_items(id) ON DELETE CASCADE` | `uuid REFERENCES public.memory_items(id) ON DELETE CASCADE` | Target memory node |
| `to_activity_id` | `string \| null` | `TEXT REFERENCES activities(id) ON DELETE CASCADE` | `uuid REFERENCES public.activities(id) ON DELETE CASCADE` | Optional target activity if linking to a secondary activity |
| `relation_type` | `MemoryRelationType` | `TEXT NOT NULL` | `text NOT NULL CHECK (relation_type IN ('resolves', 'blocks', 'relates_to', 'derived_from', 'supersedes', 'follows_up', 'evidences'))` | Semantic edge |
| `note` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300)` | Optional edge annotation |
| `version` | `number` | `INTEGER NOT NULL DEFAULT 1` | `integer NOT NULL DEFAULT 1 CHECK (version >= 1)` | Optimistic concurrency version |
| `created_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Last update timestamp |
| `deleted_at` | `string \| null` | `TEXT` | `timestamptz` | Soft delete tombstone |

- **Constraints & Indexes:**
  - `CHECK ((to_memory_id IS NOT NULL AND to_activity_id IS NULL) OR (to_memory_id IS NULL AND to_activity_id IS NOT NULL))`
  - `CHECK (from_memory_id <> to_memory_id)` (no self-loops)
  - `idx_memory_relations_unique_mem` (`UNIQUE` partial): `(user_id, from_memory_id, to_memory_id, relation_type) WHERE to_memory_id IS NOT NULL AND deleted_at IS NULL`
  - `idx_memory_relations_unique_act` (`UNIQUE` partial): `(user_id, from_memory_id, to_activity_id, relation_type) WHERE to_activity_id IS NOT NULL AND deleted_at IS NULL`
  - `idx_memory_relations_to_mem`: `(user_id, to_memory_id) WHERE deleted_at IS NULL`
  - `idx_memory_relations_user_updated`: `(user_id, updated_at)`
- **Soft Delete / Archive Behavior:** Soft delete via `deleted_at`.
- **Sync Requirements:** Synced after `memory_items` and `activities`.
- **Validation Rules:** Exactly one of `to_memory_id` or `to_activity_id` must be non-null; `from_memory_id !== to_memory_id`; both endpoints must belong to `user_id` and not be soft-deleted at creation time.

---

### Entity 4: `ai_artifacts`

- **Purpose:** Stores optional AI-generated outputs (Project Intelligence briefs, Ask Morrow Q&A snapshots, or Smart Capture summaries) strictly separate from authoritative `memory_items` and `activities`, complete with verified source citations and staleness metadata.
- **Status:** **NEW TABLE** (Synced).
- **Primary Key:** `id` (`TEXT` UUIDv4 / `uuid`).
- **Foreign Keys:**
  - `user_id` → `auth.users(id) ON DELETE CASCADE`
  - `project_id` → `projects(id) ON DELETE SET NULL`
- **Ownership:** `user_id` (required; RLS enforced).
- **Fields and Types:**

| Field | TypeScript | SQLite | PostgreSQL | Constraints / Notes |
|---|---|---|---|---|
| `id` | `string` | `TEXT PRIMARY KEY NOT NULL` | `uuid PRIMARY KEY` | UUIDv4 |
| `user_id` | `string` | `TEXT NOT NULL` | `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Owner |
| `project_id` | `string \| null` | `TEXT REFERENCES projects(id) ON DELETE SET NULL` | `uuid REFERENCES public.projects(id) ON DELETE SET NULL` | Scoped project (if Project Intelligence or scoped Ask Morrow) |
| `artifact_type` | `AiArtifactType` | `TEXT NOT NULL` | `text NOT NULL CHECK (artifact_type IN ('project_summary', 'ask_answer', 'smart_capture_preview'))` | Workflow type |
| `prompt_text` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT '' CHECK (char_length(prompt_text) <= 2000)` | User question or generation scope label |
| `title` | `string` | `TEXT NOT NULL` | `text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200)` | Display title |
| `content` | `string` | `TEXT NOT NULL` | `text NOT NULL CHECK (char_length(content) <= 16000)` | Markdown / structured text output |
| `citations_json` | `string` | `TEXT NOT NULL DEFAULT '[]'` | `jsonb NOT NULL DEFAULT '[]'::jsonb` | Array of `{ entity_type, entity_id, title, date_label, excerpt }` verified against retrieved user records |
| `source_snapshot_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL` | Max `updated_at` of cited/scoped records at generation time (enables deterministic stale detection) |
| `provider` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT ''` | Provider adapter identifier (e.g., `'gemini'`, `'openai'`, `'anthropic'`) |
| `model` | `string` | `TEXT NOT NULL DEFAULT ''` | `text NOT NULL DEFAULT ''` | Model identifier used |
| `status` | `AiArtifactStatus` | `TEXT NOT NULL DEFAULT 'saved'` | `text NOT NULL DEFAULT 'saved' CHECK (status IN ('draft', 'saved', 'dismissed'))` | User lifecycle state |
| `version` | `number` | `INTEGER NOT NULL DEFAULT 1` | `integer NOT NULL DEFAULT 1 CHECK (version >= 1)` | Optimistic concurrency version |
| `created_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Creation timestamp |
| `updated_at` | `string` | `TEXT NOT NULL` | `timestamptz NOT NULL DEFAULT now()` | Last update timestamp |
| `deleted_at` | `string \| null` | `TEXT` | `timestamptz` | Soft delete tombstone |

- **Indexes:**
  - `idx_ai_artifacts_user_project`: `(user_id, project_id, artifact_type, created_at DESC) WHERE deleted_at IS NULL`
  - `idx_ai_artifacts_user_updated`: `(user_id, updated_at)`
- **Soft Delete / Archive Behavior:** Soft delete via `deleted_at` or `status = 'dismissed'`.
- **Sync Requirements:** Synced after `projects` (so `project_id` FK resolves cleanly on pull/push).
- **Validation Rules:** `citations_json` must be a valid JSON array where every citation includes non-empty `entity_type` (`'activity' | 'memory_item' | 'daily_note' | 'project'`) and UUID `entity_id`.

---

## 5. How Work Memory Maps to All 9 Required Concepts

| Required Concept | Storage Representation |
|---|---|
| 1. Work notes | `memory_items` (`kind = 'note'`, `review_status = 'approved'`) |
| 2. Decisions | `memory_items` (`kind = 'decision'`, optional `memory_relations` `supersedes` / `resolves`) |
| 3. Blockers | `memory_items` (`kind = 'blocker'`, `status = 'active' \| 'resolved'`, `resolved_at`) |
| 4. Learnings | `memory_items` (`kind = 'learning'`) |
| 5. Next steps | `memory_items` (`kind = 'next_step'`, `status = 'active' \| 'completed'`, `resolved_at`) |
| 6. Resources & evidence | `memory_items` (`kind = 'resource'`, `resource_url` + optional `memory_relations` `evidences` to a decision/activity) |
| 7. Timer-derived work sessions | `time_sessions` (`source = 'timer'`) attached to `activities`, optionally spawning `memory_items` with `time_session_id` + `activity_id` + `memory_sources` (`source_type = 'timer'`) |
| 8. Voice-derived drafts | `memory_sources` (`source_type = 'voice'`, `raw_text` = transcript) → `memory_items` (`review_status = 'draft'`) → approved by user (`review_status = 'approved'`) |
| 9. User-authorized imported records | `memory_sources` (`source_type = 'github_import'` etc., `external_id` + `content_hash`) → `memory_items` (`review_status = 'draft'` or preview-approved `'approved'`) |
