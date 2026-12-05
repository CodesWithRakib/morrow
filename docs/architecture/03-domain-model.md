# 03 — Domain Model & Business Rules: Morrow

## 1. Core Domain Entities

### `Profile`
- `id` (UUID, matches `auth.users.id` when authenticated, or stable local ID before/offline)
- `display_name`: string (1–80 chars)
- `email`: string
- `timezone`: IANA timezone string (e.g., `Asia/Dhaka`, `America/New_York`)
- `locale`: string (e.g., `en-US`)
- `work_type`: `'developer' | 'freelancer' | 'both' | 'other'`
- `working_style`: `'deep_focus' | 'client_retainers' | 'mixed' | 'flexible'`
- `daily_target_minutes`: number | null (`0`–`960`)
- `theme_preference`: `'system' | 'light' | 'dark'`
- `week_starts_on`: `0 | 1` (0 = Sunday, 1 = Monday default)
- `onboarding_completed`: boolean
- `created_at`, `updated_at`: UTC ISO-8601

### `Project`
- `id`: UUID
- `user_id`: UUID
- `name`: string (1–80 chars, trimmed)
- `description`: string (0–500 chars)
- `project_type`: `'client' | 'product' | 'internal' | 'learning'`
- `color`: validated Morrow palette key (`olive | clay | slate | moss | ochre | plum | espresso | cobalt`)
- `status`: `'active' | 'archived'`
- `created_at`, `updated_at`: UTC ISO-8601
- `archived_at`: UTC ISO-8601 | null
- `version`: integer (optimistic concurrency)

### `Activity`
- `id`: UUID
- `user_id`: UUID
- `project_id`: UUID | null (nullable—project is strictly optional)
- `title`: string (1–160 chars)
- `description`: string (0–4000 chars)
- `activity_date`: `YYYY-MM-DD` (user local date at time of capture/entry)
- `status`: `'completed' | 'in_progress'`
- `source`: `'quick_note' | 'timer' | 'manual'`
- `manual_duration_seconds`: integer >= 0 (used only when logged with duration without explicit start/end session, or synced as a manual `TimeSession`; canonical rule: **all timed/logged durations live in `TimeSession` rows** so there is one unified duration source!)
- `created_at`, `updated_at`: UTC ISO-8601
- `deleted_at`: UTC ISO-8601 | null (soft delete tombstone)
- `version`: integer

*Design Decision — Unified Duration Source:*
To eliminate any risk of double-counting between `Activity` and `TimeSession`:
- A **Quick Note** activity has 0 `TimeSession` rows (0m duration) unless the user later adds time or runs a timer on it.
- A **Timer** or **Manual Log** activity stores its time strictly in one or more `TimeSession` rows (`source = 'timer' | 'manual'`).
- Activity total duration = non-overlapping merged intervals (for sessions with `started_at` & `ended_at`) + duration-only manual sessions (`started_at IS NULL` & `duration_seconds > 0`).

### `TimeSession`
- `id`: UUID
- `user_id`: UUID
- `activity_id`: UUID (FK → `activities.id`)
- `source`: `'timer' | 'manual'`
- `status`: `'running' | 'paused' | 'completed' | 'discarded'`
- `started_at`: UTC ISO-8601 | null (required for `'timer'`, optional for `'manual'`)
- `ended_at`: UTC ISO-8601 | null
- `paused_at`: UTC ISO-8601 | null (timestamp when currently paused)
- `accumulated_paused_seconds`: integer >= 0
- `duration_seconds`: integer >= 0 (computed final duration on completion, or entered manual duration)
- `clock_anomaly`: boolean (true if backward system clock jump detected)
- `created_at`, `updated_at`, `deleted_at`: UTC ISO-8601 | null
- `version`: integer

### `DailyNote` (Daily Reflection)
- `id`: UUID
- `user_id`: UUID
- `note_date`: `YYYY-MM-DD` (unique per `user_id` + `note_date`)
- `went_well`: string
- `needs_attention`: string
- `general_note`: string
- `created_at`, `updated_at`: UTC ISO-8601
- `version`: integer

### `SavedReport`
- `id`: UUID
- `user_id`: UUID
- `report_type`: `'daily' | 'weekly' | 'project' | 'custom'`
- `title`: string
- `start_date`: `YYYY-MM-DD`
- `end_date`: `YYYY-MM-DD`
- `project_id`: UUID | null
- `generated_content`: string (immutable baseline snapshot)
- `edited_content`: string (user-edited content, equals `generated_content` initially)
- `created_at`, `updated_at`: UTC ISO-8601
- `deleted_at`: UTC ISO-8601 | null
- `version`: integer

### `ReminderPreference`
- `id`: UUID
- `user_id`: UUID
- `type`: `'daily_log' | 'pending_work'`
- `enabled`: boolean
- `local_time`: `HH:MM` (24-hour local time)
- `quiet_hours_enabled`: boolean
- `quiet_start`: `HH:MM`
- `quiet_end`: `HH:MM`
- `created_at`, `updated_at`: UTC ISO-8601

### `SyncMetadata` & `SyncOutbox` (Local + Cursor)
- `sync_metadata`: `id`, `user_id`, `last_sync_at`, `sync_cursor`, `updated_at`.
- `sync_outbox`: `id`, `user_id`, `entity_type`, `entity_id`, `operation` (`upsert | delete`), `payload_json`, `idempotency_key`, `attempts`, `next_retry_at`, `status` (`pending | processing | failed | dead_letter`), `last_error`, `created_at`.
- `sync_conflicts`: `id`, `entity_type`, `entity_id`, `local_payload_json`, `server_payload_json`, `detected_at`, `resolved_at`.

---

## 2. Invariant Business Rules

1. **Max 1 Active Timer:** A user may have at most ONE `TimeSession` with `status IN ('running', 'paused')` at any instant (enforced both in domain service and partial unique index!).
2. **Paused Time Excluded:** Time elapsed between `paused_at` and resume is added to `accumulated_paused_seconds` and subtracted from total elapsed time.
3. **No Double-Counting Overlapping Intervals:** When computing daily/weekly/project totals across `TimeSession` rows that have both `started_at` and `ended_at`, overlapping UTC intervals are merged via interval union before summing seconds. Duration-only manual sessions (`started_at IS NULL`) are added separately.
4. **Archive Preserves History:** Projects with existing activities cannot be hard-deleted; archiving sets `status = 'archived'` and `archived_at` while keeping all `activities.project_id` links intact.
5. **Tombstone Deletion:** Deleting an activity or session sets `deleted_at = now()` so offline sync propagates deletes cleanly without resurrection.
6. **Honest Reporting:** Reports derive 100% from non-deleted `Activity`, `TimeSession`, `Project`, and `DailyNote` rows. Unfinished (`in_progress`) activities are listed separately from `completed` activities.
