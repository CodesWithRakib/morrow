# Architecture, Database & Sync Migration Plan

## 1. Recommended Domain & Module Boundaries

Preserve the existing clean 4-layer architecture (`app/` → `src/features/` → `src/domain/` → `src/infrastructure/`):

```text
src/
├── domain/
│   ├── entities/
│   │   └── index.ts                  # Extend with MemorySource, MemoryItem, MemoryRelation, AiArtifact, updated SyncEntityType
│   ├── schemas/
│   │   └── index.ts                  # Extend with Zod schemas for memoryCapture, memoryEdit, memoryRelation, smartCapture, askMorrow
│   └── services/
│       ├── intervals.ts              # Preserved untouched
│       ├── timerEngine.ts            # Preserved untouched
│       ├── reportGenerator.ts        # Optionally accept approved MemoryItem[] for enriched period reports
│       ├── syncPolicy.ts             # Extend SYNC_ENTITY_ORDER for 4 new synced tables
│       ├── contextResume.ts          # NEW: Deterministic Context Resume engine (pure TS)
│       ├── projectBrain.ts           # NEW: Pure Project Brain view-model builder (pure TS)
│       └── ai/
│           ├── types.ts              # NEW: Provider-agnostic AiGatewayPort & citation verification contracts
│           └── citationVerifier.ts   # NEW: Pure citation ID whitelist & grounding validator
├── infrastructure/
│   ├── sqlite/
│   │   ├── migrations.ts             # Extend SQLITE_MIGRATIONS with v4 (tables) + v5 (FTS5 + safe fallback)
│   │   └── repositories/
│   │       ├── memoryRepository.ts   # NEW: CRUD, draft review, relations, FTS5/LIKE search, source dedup
│   │       ├── aiArtifactRepository.ts # NEW: Persist/query/dismiss AI artifacts
│   │       ├── projectRepository.ts  # Extend listWithStats / add ProjectBrain aggregate query helpers
│   │       ├── activityRepository.ts # Add optional memory badge count hydration; keep time totals untouched
│   │       └── notesAndReportsRepository.ts # Preserve; optional search union integration
│   ├── sync/
│   │   └── syncEngine.ts             # Extend PULL_TABLES, normalizePayloadForPostgres, applyRemoteRowToSqlite, fix user_id pull & keep_local conflict bug
│   ├── ai/
│   │   └── supabaseAiClient.ts       # NEW: Calls Supabase Edge Function `ai-gateway` via JWT + AbortController
│   ├── capture/
│   │   └── voiceCaptureService.ts    # NEW: Explicit audio recording + Edge transcription + temp file cleanup
│   ├── export/
│   │   └── dataExporter.ts           # Bump schema_version to 2 (backward-compatible additive fields for memory_sources, memory_items, memory_relations, ai_artifacts)
│   └── auth/
│       └── authSession.ts            # Update deleteAccount() to purge the 4 new SQLite tables cleanly
└── features/
    ├── capture/
    │   ├── CaptureSheet.tsx          # Upgrade with Work Memory kind chips, active-timer attach, AI organize, voice trigger
    │   └── DraftReviewSheet.tsx      # NEW: Shared draft approval UI (Smart Capture & Voice)
    ├── project-brain/
    │   └── useProjectBrain.ts        # NEW: React Query hook combining project + activities + sessions + memories + relations + aiArtifacts
    └── ai/
        └── useAskMorrow.ts           # NEW: Local retrieval + Edge invocation + citation validation state machine
```

---

## 2. Repository & Service Changes

1. **`memoryRepository` (`src/infrastructure/sqlite/repositories/memoryRepository.ts`):**
   - `createMemory(userId, input)` — wraps optional `memory_sources` insert + `memory_items` insert + `enqueueOutboxMutation` inside `db.withTransactionAsync`.
   - `createDraftBatch(userId, sourceInput, draftItems)` — atomically persists `memory_sources` + `N` `review_status = 'draft'` `memory_items` + outbox entries.
   - `approveDrafts(userId, approvals[])` — transitions selected drafts to `review_status = 'approved'` (with user edits), rejects/soft-deletes unchecked drafts, increments `version`, enqueues outbox.
   - `updateMemory(userId, id, expectedVersion, patch)` — optimistic version check (`SYNC_CONFLICT`), auto-sets `resolved_at` when transitioning to `'resolved'` or `'completed'`.
   - `softDelete(userId, id)` & `restoreDeleted(userId, id)` — tombstone pattern matching `activityRepository`.
   - `createRelation(userId, input)` & `softDeleteRelation(userId, relationId)` — validates ownership of both endpoints before insert.
   - `findSourceByExternalId(userId, sourceType, externalId)` — deduplication check before creating duplicate link/GitHub/voice imports.
   - `searchMemories(userId, query, filters)` — FTS5 BM25 query with automatic `LOWER(...) LIKE` fallback if FTS5 table/module is unavailable on a given SQLite build.
   - `listForProjectBrain(userId, projectId)` — single-batch query returning approved `memory_items`, active `memory_relations`, `memory_sources`, and draft count.
2. **`projectRepository`:**
   - Extend `ProjectWithStats` (or add `ProjectWithBrainStats`) with `open_blockers_count`, `pending_next_steps_count`, and `last_memory_at` via left-joined conditional aggregation, preserving existing `activity_count` and `total_duration_seconds`.
3. **`timerRepository`:**
   - `stopAndSave` remains untouched in its core signature; returns `{ session, activity }` or keeps returning `TimeSession` while `app/timer/index.tsx` reads `activeCtx` to open the optional post-stop **Session Wrap-Up** prompt.
4. **`dataExporter.ts`:**
   - `buildUserExportPayload(userId)` includes `memory_sources`, `memory_items`, `memory_relations`, and `ai_artifacts` (`schema_version: 2`), preserving all existing v1 top-level keys (`profile`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`).

---

## 3. SQLite Migration Plan (`src/infrastructure/sqlite/migrations.ts`)

All migrations are **strictly additive** (never `DROP` or rebuild existing user tables).

### Migration Version 4: `work_memory_schema`
Statements inside `db.withTransactionAsync` (`PRAGMA foreign_keys = ON`):
1. `CREATE TABLE IF NOT EXISTS memory_sources (...)` + indexes (`idx_memory_sources_user_dedup`, `idx_memory_sources_user_hash`, `idx_memory_sources_user_updated`).
2. `CREATE TABLE IF NOT EXISTS memory_items (...)` + indexes (`idx_memory_items_user_active_date`, `idx_memory_items_user_project_kind`, `idx_memory_items_user_activity`, `idx_memory_items_user_drafts`, `idx_memory_items_user_updated`).
3. `CREATE TABLE IF NOT EXISTS memory_relations (...)` + unique partial indexes (`idx_memory_relations_unique_mem`, `idx_memory_relations_unique_act`) + lookup indexes.
4. `CREATE TABLE IF NOT EXISTS ai_artifacts (...)` + indexes (`idx_ai_artifacts_user_project`, `idx_ai_artifacts_user_updated`).

### Migration Version 5: `work_memory_search_fts`
1. Create FTS5 virtual tables (`CREATE VIRTUAL TABLE IF NOT EXISTS memory_items_fts USING fts5(item_id UNINDEXED, user_id UNINDEXED, title, body, tags_text, tokenize='unicode61');`) and SQLite triggers (`AFTER INSERT`, `AFTER UPDATE`, `AFTER DELETE`) keeping `memory_items_fts` synchronized when `deleted_at IS NULL AND review_status = 'approved'`.
2. **Compatibility Safeguard:** Before executing FTS5 DDL, probe support or catch unsupported-module error cleanly in a capability flag (`supportsFts5()`), ensuring neither `expo-sqlite` on older Android devices nor `node:sqlite` in Jest ever crashes migration startup. All search queries check `hasFts5Table(db)` and fall back to indexed `LOWER(...) LIKE` seamlessly.
   *(Note: Verify `node:sqlite` FTS5 support in Jest during Ticket 1 implementation; initial inspection uses standard Node `DatabaseSync`.)*

---

## 4. Supabase Migration Plan (`supabase/migrations/`)

### `0003_work_memory_schema.sql`
- Creates `public.memory_sources`, `public.memory_items`, `public.memory_relations`, `public.ai_artifacts` matching [`work-memory-domain-model.md`](./work-memory-domain-model.md) with all `CHECK` constraints, `jsonb` columns, FKs, and indexes.
- Adds `GIN` full-text index on `public.memory_items` (`to_tsvector('english', coalesce(title, '') || ' ' || coalesce(body, ''))`) for optional server-side retrieval later.
- *(Reconciliation note for MOR-003: `public.ai_usage_daily` is intentionally deferred from `0003`/`0004` to the Phase 4 AI Gateway migration so quota tables ship together with the Edge AI Gateway implementation.)*

### `0004_work_memory_rls_and_functions.sql`
1. Attach `public.set_updated_at()` `BEFORE UPDATE` triggers to `memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts`.
2. Attach `public.prevent_user_id_mutation()` (`BEFORE UPDATE`) on all 4 Work Memory tables and `public.prevent_memory_source_raw_text_mutation()` (`BEFORE UPDATE`) on `memory_sources` so provenance `raw_text` is immutable.
3. Enable and force RLS (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`) on all 4 new user-owned tables with `SELECT`, `INSERT`, `UPDATE` policies (`TO authenticated`, `auth.uid() = user_id`), explicit `FOR DELETE TO authenticated USING (false)`, and `REVOKE ALL ... FROM PUBLIC, anon` + `GRANT SELECT, INSERT, UPDATE ... TO authenticated` (soft-delete only for clients).
4. **Cross-user FK integrity triggers** (`BEFORE INSERT OR UPDATE`) on `memory_sources`, `memory_items`, `memory_relations`, and `ai_artifacts`: verifies referenced `project_id`, `activity_id`, `time_session_id`, `daily_note_id`, `source_id`, `from_memory_id`, `to_memory_id`, `to_activity_id` belong to `NEW.user_id` so a malicious client cannot link to another user's UUID.
5. **Update `public.delete_own_account()` RPC:** Delete `ai_artifacts`, `memory_relations`, `memory_items`, `memory_sources` for `v_uid` **before** deleting `time_sessions`, `activities`, `projects`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata`, `profiles`, `auth.users`. *(Phase 4 will extend `delete_own_account()` when `ai_usage_daily` is introduced.)*

---

## 5. Outbox & Sync Compatibility (`src/domain/services/syncPolicy.ts` & `src/infrastructure/sync/syncEngine.ts`)

### 5.1 Updated Dependency Push Order (`SYNC_ENTITY_ORDER`)
```ts
export const SYNC_ENTITY_ORDER: Record<SyncEntityType, number> = {
  profiles: 1,
  projects: 2,
  activities: 3,
  time_sessions: 4,
  daily_notes: 5,
  saved_reports: 6,
  reminders: 7,
  memory_sources: 8,
  memory_items: 9,
  memory_relations: 10,
  ai_artifacts: 11,
};
```
`PULL_TABLES` uses the exact same ordered list so parent rows (`projects`, `activities`, `time_sessions`, `daily_notes`, `memory_sources`) are always pulled and applied before child rows (`memory_items`, `memory_relations`), preventing `FOREIGN KEY constraint failed` in SQLite when `PRAGMA foreign_keys = ON`.

### 5.2 Payload Normalization (SQLite ↔ PostgreSQL)
- **Push (`normalizePayloadForPostgres`):**
  - Parse SQLite JSON text fields (`memory_sources.metadata_json`, `memory_items.tags_json`, `memory_items.metadata_json`, `ai_artifacts.citations_json`) into JS objects/arrays so Supabase PostgREST writes proper `jsonb` values (not double-encoded JSON strings).
- **Pull (`applyRemoteRowToSqlite`):**
  - Stringify `jsonb` fields (`typeof val === 'string' ? val : JSON.stringify(val ?? fallback)`) when inserting into SQLite `TEXT` columns.
  - Always use `INSERT ... ON CONFLICT(id) DO UPDATE SET ...` (never `INSERT OR REPLACE`) so SQLite FK `ON DELETE SET NULL / CASCADE` never triggers.

### 5.3 Hardening Existing Sync Bugs Found in Audit
1. **User-scoped pull check:** Update `syncEngine.ts` lines 237 & 251 to `WHERE id = ? AND user_id = ?` so cross-account UUID collisions (even theoretical) cannot leak metadata.
2. **Fix `resolveConflict('keep_local')`:** Also update the local SQLite record's `version = bumpedVersion` and `updated_at = now` inside the transaction, and use `enqueueOutboxMutation` instead of raw `INSERT INTO sync_outbox` so outbox coalescing stays consistent.
3. **Sync cursor safety during partial schema upgrades:** When a client upgrades from v3 to v4+ while already having `sync_metadata.last_sync_at` populated, **new tables** (`memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts`) would miss older cloud rows if another device already created memories before this device upgraded!
   - **Solution:** Track `schema_version` or per-table pull bootstrap: on the **first sync after SQLite migration v4**, pull the 4 new tables with cursor `'1970-01-01T00:00:00.000Z'` once (or store `memory_sync_bootstrapped = 1` in `sync_metadata` / `schema_migrations`) before advancing the unified cursor.

---

## 6. Account Switching, Sign-Out & Account Deletion Cleanup

1. **Normal Sign-Out (`authService.signOut()` + `AuthAndSyncProvider.signOut()`):**
   - Preserves local SQLite records scoped by `user_id = ?` (matching existing Morrow offline-first design so signing back into the same account or switching accounts on a personal device does not lose unsynced offline work).
   - Clears `LOCAL_SESSION_KEY` in `SecureStore`, clears TanStack Query cache (`queryClient.clear()`), resets `uiStore` (`resetOnSignOut()`), cancels any in-flight AI `AbortController` requests, and deletes temporary unsubmitted voice audio files in `Paths.cache`.
   - **Unsynced warning:** Preserve the existing `pendingOutboxCount > 0` `ConfirmDialog` on sign-out in `app/settings/index.tsx`.
2. **Account Switching:**
   - Every repository query, FTS5 search, Context Resume query, and sync pull filters strictly by `user_id = ?`. Signing in as User B loads only User B's rows; User A's rows remain invisible in SQLite.
   - **Optional Shared-Device Wipe:** Add a secondary option or documented note for future shared-device support (`purgeLocalUserData(userId)`), while keeping default sign-out non-destructive for unsynced offline data.
3. **Account Deletion (`authService.deleteAccount(userId)`):**
   - Calls updated `delete_own_account()` RPC on Supabase, then deletes `ai_artifacts`, `memory_relations`, `memory_items`, `memory_sources` in SQLite **before** `daily_notes`, `time_sessions`, `activities`, `projects`, `profiles` inside a single SQLite transaction.

---

## 7. Search Indexing Strategy

1. **Primary Index (SQLite FTS5):**
   - Virtual table `memory_items_fts` indexes `title`, `body`, `tags_text` with `unicode61` tokenizer (diacritic folding & prefix matching `term*`).
   - Joined against `memory_items` where `user_id = ? AND deleted_at IS NULL AND review_status = 'approved'`.
2. **Optional Activities FTS5 (or keep indexed `LIKE`):**
   - Extend `GlobalSearchScreen` (`app/search/index.tsx`) to query `activities`, `memory_items`, `projects`, `daily_notes`, and `saved_reports` concurrently.
3. **Fallback:** If FTS5 is absent at runtime, transparently run `LOWER(title) LIKE ? OR LOWER(body) LIKE ? OR LOWER(tags_json) LIKE ?`.
4. **PostgreSQL:** `GIN (to_tsvector('english', ...))` index ready for server-side queries if ever needed, without changing mobile-first local search.

---

## 8. Backward Compatibility & Rollback Strategy

### Backward Compatibility for Existing Users
- **Zero data deletion or rebuild:** `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, and `profiles` keep 100% of their rows, IDs, versions, and sync cursors untouched.
- **Immediate Project Brain value on Day 1:** Even with `0` rows in `memory_items`, opening any existing project immediately computes `Overview`, `Work Timeline`, `Last completed work`, `Last session`, and `Days since last work` from existing `activities` and `time_sessions`.
- **Route compatibility:** If `journal` / `reports` tab paths change to `memory` / `insights`, keep thin Expo Router redirects or preserve deep links so existing notification taps and bookmarks never 404.

### Rollback Strategy
- **Supabase Rollback:** `0003` and `0004` are strictly additive tables + updated `delete_own_account()`. If an app release must roll back to v1.0, older clients simply ignore the 4 new PostgreSQL tables (`PULL_TABLES` only queries the original 7 tables) and continue syncing `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, and `profiles` without errors.
- **Mobile Client Rollback / Feature Flags:**
  - Gate Hybrid AI (`EXPO_PUBLIC_AI_ENABLED` / user toggle) and Voice Capture behind runtime capability flags so either feature can be disabled cleanly without a schema rollback.
  - Because `SQLITE_MIGRATIONS` v4–v5 never alter existing columns or constraints on v1–v3 tables, existing repositories continue working even if new UI modules are toggled off.
  - Never issue `DROP TABLE` on rollback in production — user-created memories remain safely preserved on-device and in Supabase.
