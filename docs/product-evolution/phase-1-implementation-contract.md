# Phase 1 Implementation Contract (`MOR-001` – `MOR-005`)

Phase 1 delivers the **Work Memory data foundation, SQLite & Supabase schemas, repositories, JSON export v2, and hardened offline sync** with **zero regressions** to existing `activities`, `time_sessions`, `projects`, `daily_notes`, `saved_reports`, and `reminders`.

---

## Phase 1 Execution Tracking

| Ticket | Title | Status | Last Verified |
|---|---|---|---|
| `MOR-001` | Domain Entities & Zod Validation Schemas | **Completed** | `2026-12-05` (`typecheck`, `lint`, `14/14` Jest suites / `83/83` tests) |
| `MOR-002` | SQLite Migrations v4 & v5 (Additive Tables + Guarded FTS5) | **Completed** | `2026-12-05` (`typecheck`, `lint`, `15/15` Jest suites / `91/91` tests, `expo-doctor` `20/20`) |
| `MOR-003` | Supabase Migrations (`0003` & `0004`) + RLS + `delete_own_account()` | Not Started | — |
| `MOR-004` | `memoryRepository`, `aiArtifactRepository`, Detach-on-Delete & Export v2 | Not Started | — |
| `MOR-005` | Sync Engine & Sync Policy Hardening + Work Memory Sync | Not Started | — |

### `MOR-001` Completion Record
- **Status:** Completed (`2026-12-05`)
- **Exact Files Changed:**
  - `src/domain/entities/index.ts`
  - `src/domain/schemas/index.ts`
  - `src/testing/__tests__/schemas.test.ts`
  - `docs/product-evolution/phase-1-implementation-contract.md`
- **Domain Contracts Implemented:**
  - Types/Unions (`src/domain/entities/index.ts`): `WorkMemorySyncEntityType`, `MemoryKind`, `MemoryStatus`, `MemoryReviewStatus`, `MemoryImportance`, `MemorySourceType`, `MemoryRelationType`, `AiArtifactType`, `AiArtifactStatus`, `AiCitationEntityType`.
  - Interfaces (`src/domain/entities/index.ts`): `MemorySource`, `MemoryItem`, `MemoryRelation`, `AiCitation`, `AiArtifact` (with `AIArtifact` alias), `MemoryItemWithRelations`.
  - Schemas & Constants (`src/domain/schemas/index.ts`): `MEMORY_KINDS`, `MEMORY_STATUSES`, `MEMORY_REVIEW_STATUSES`, `MEMORY_IMPORTANCES`, `MEMORY_SOURCE_TYPES`, `MEMORY_RELATION_TYPES`, `AI_ARTIFACT_TYPES`, `AI_ARTIFACT_STATUSES`, `AI_CITATION_ENTITY_TYPES`, `isoTimestampSchema`, `resourceUrlSchema`, `createJsonObjectStringSchema`, `memoryMetadataJsonSchema`, `memoryTagsSchema`, `memoryTagsJsonSchema`, `memorySourceSchema`, `memorySourceRecordSchema`, `memoryCaptureSchema`, `memoryDraftSchema`, `memoryUpdateSchema`, `memoryItemRecordSchema`, `memoryRelationSchema`, `memoryRelationRecordSchema`, `aiCitationSchema`, `aiCitationsJsonSchema`, `aiArtifactSchema`, `aiArtifactRecordSchema`.
- **Tests Added (`src/testing/__tests__/schemas.test.ts`):**
  - 10 new Work Memory test blocks (`83` total tests across `14` suites) covering valid/invalid `MemorySource` records, all 6 `MemoryItem` kinds, all 4 statuses + kind-status consistency, all 3 `review_status` values + `draft`-vs-`approved` bypass prevention, optional relation references + XOR/self-loop rules, UUID/ISO-8601/YYYY-MM-DD validation, URL scheme allowlist, `AIArtifact` types/statuses/citations, and field length boundaries.
- **Verification Results:**
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (`0` errors)
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings)
  - `npm test -- --runInBand`: **PASS** (`14/14` suites, `83/83` tests, `34.314 s`)
- **Resolved/Documented Specification Ambiguities:**
  1. **`SyncEntityType` deferred merge:** `src/domain/services/syncPolicy.ts` types `SYNC_ENTITY_ORDER` as `Record<SyncEntityType, number>`. Extending `SyncEntityType` directly in `MOR-001` would require modifying `syncPolicy.ts` and `syncEngine.ts` prematurely; therefore `WorkMemorySyncEntityType` is exported separately in `MOR-001` and will be unioned into `SyncEntityType` in `MOR-005`.
  2. **`resolved_at` when `status === 'archived'`:** `memoryItemRecordSchema` requires `resolved_at` non-null for `'resolved'`/`'completed'`, requires `null` for `'active'`, and allows either `null` or a valid ISO timestamp for `'archived'` so resolved blockers or completed next steps retain their historical `resolved_at` if archived later.
  3. **`file://` URI whitespace:** `resourceUrlSchema` allows spaces within `file://` local document path segments (while disallowing leading spaces or whitespace in `http://`, `https://`, and `doc://` URIs) and restricts schemes strictly to `http://`, `https://`, `file://`, and `doc://`.

### `MOR-002` Completion Record
- **Status:** Completed (`2026-12-05`)
- **Exact Files Changed:**
  - `src/infrastructure/sqlite/migrations.ts` (added `v4: work_memory_schema`, `v5: work_memory_search_fts`)
  - `src/infrastructure/sqlite/database.ts` (support optional `migration.apply(db)` inside transactional `runMigrations`)
  - `src/infrastructure/sqlite/fts5.ts` *(new — FTS5 probe, per-connection `WeakMap` cache, `sanitizeFts5Query`, `searchApprovedMemoryItems` with `LIKE` fallback)*
  - `src/infrastructure/sqlite/repositories/activityRepository.ts` (ADR-002: detach `activity_id = NULL` on soft-delete while preserving `memory_items` and `project_id`; outbox mutation for detached `memory_items` deferred to `MOR-004`/`MOR-005`)
  - `src/infrastructure/auth/authSession.ts` (ordered local cleanup of `ai_artifacts`, `memory_relations`, `memory_items`, `memory_sources` in `deleteAccount`)
  - `src/testing/__tests__/sqlite-integration.test.ts` (updated v2 upgrade assertion to `SQLITE_MIGRATIONS.map((m) => m.version)`)
  - `src/testing/__tests__/sqlite-work-memory-migrations.test.ts` *(new — 8 comprehensive migration/FK/ADR-002/FTS5 tests)*
  - `docs/product-evolution/fts5-compatibility-report.md`
  - `docs/product-evolution/phase-1-implementation-contract.md`
- **Migration v4 Schema Details (`work_memory_schema`):**
  - Created 4 additive tables: `memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts` with `TEXT` JSON columns, ISO-8601 UTC timestamps, `CHECK` constraints (kind/status/resolved_at consistency, XOR relation target, no self-loops, bounded lengths), and FKs (`ON DELETE SET NULL` for `memory_items` optional parents and `ai_artifacts.project_id`; `ON DELETE CASCADE` for `memory_relations`).
  - Added indexes: `idx_memory_sources_user_dedup` (unique partial), `idx_memory_sources_user_hash`, `idx_memory_sources_user_updated`, `idx_memory_items_user_active_date`, `idx_memory_items_user_project_kind`, `idx_memory_items_user_activity`, `idx_memory_items_user_drafts`, `idx_memory_items_user_updated`, `idx_memory_relations_unique_mem` (unique partial), `idx_memory_relations_unique_act` (unique partial), `idx_memory_relations_to_mem`, `idx_memory_relations_user_updated`, `idx_ai_artifacts_user_project`, `idx_ai_artifacts_user_updated`.
  - Added cross-user ownership triggers (`trg_memory_sources_owner_*`, `trg_memory_items_owner_*`, `trg_memory_relations_owner_*`, `trg_ai_artifacts_owner_*`) rejecting cross-user FK references (`CROSS_USER_REFERENCE`).
- **Migration v5 FTS5 & Fallback Details (`work_memory_search_fts`):**
  - `probeFts5Support(db)` tests `CREATE VIRTUAL TABLE IF NOT EXISTS temp._morrow_fts5_probe USING fts5(x)` inside a `SAVEPOINT` so a failed probe never aborts the migration transaction.
  - When supported, `initializeOptionalFts5(db)` creates `memory_items_fts` (`unicode61`), attaches `AFTER INSERT` / `AFTER UPDATE` / `AFTER DELETE` triggers indexing strictly `deleted_at IS NULL AND review_status = 'approved'`, backfills existing approved rows, and caches `true` in `WeakMap<DbExecutor, boolean>`.
  - When unsupported or if initialization fails, rolls back only the `SAVEPOINT`, caches `false` (never silently marking FTS5 enabled and never retrying failed DDL on subsequent searches), and completes migration v5 cleanly so `searchApprovedMemoryItems` routes to user-scoped indexed `LOWER(...) LIKE` fallback.
  - `sanitizeFts5Query()` extracts Unicode alphanumeric tokens into `"token"*` prefix terms, bypassing/falling back safely on empty or operator-only input without throwing `fts5: syntax error`.
- **Failed Migration Recovery Strategy:**
  - Every migration runs atomically inside `db.withTransactionAsync(...)` serialized via `createTransactionQueue()`. If v4 fails mid-way (e.g., disk error), `ROLLBACK` cleans all partial v4 tables/indexes/triggers and leaves `schema_migrations` at v3, allowing automatic clean retry on the next `getDatabase()` launch with zero user data corruption.
- **Account Deletion & Activity Soft-Delete Implications:**
  - `activityRepository.softDelete` detaches `activity_id = NULL` and bumps `version` / `updated_at` on linked `memory_items` without deleting them or clearing `project_id`. Outbox emission for detached `memory_items` will be wired in `MOR-004`/`MOR-005` once `SyncEntityType` includes `'memory_items'`.
  - `authService.deleteAccount` deletes `ai_artifacts`, `memory_relations`, `memory_items`, `memory_sources` before `reminders`, `saved_reports`, `daily_notes`, `time_sessions`, `activities`, `projects`, and `profiles`.
- **Verification Results:**
  - `npm run typecheck`: **PASS** (`0` errors)
  - `npm run lint`: **PASS** (`0` errors, `0` warnings)
  - `npm test -- --runInBand`: **PASS** (`15/15` suites, `91/91` tests, `28.785 s`)
  - `npx expo-doctor`: **PASS** (`20/20` checks passed)
- **Remaining Device-Level Verification:**
  - Physical Android and iOS runtime verification of `expo-sqlite` FTS5 (`memory_items_fts` creation, triggers, and `MATCH`) remains pending EAS build / device execution (only Jest `node:sqlite` runtime execution and native build flags were verified on this host).

---

## Global Phase 1 Invariants

1. **No duplicate sources of truth:** `activities` + `time_sessions` own work logs & durations; `memory_items` owns structured memories; `memory_sources` owns raw provenance/dedup; `ai_artifacts` owns optional AI summaries/answers.
2. **Additive only:** Never `DROP` or rebuild existing tables (`profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`).
3. **Strict user scoping:** Every SQLite query and every Supabase RLS policy enforces `user_id` (or `id` on `profiles`).
4. **FTS5 optionality:** SQLite FTS5 must probe safely and fall back cleanly to indexed `LIKE` if unavailable.
5. **Activity soft-delete preservation (ADR-002):** `activityRepository.softDelete` detaches `memory_items.activity_id` (`NULL`) instead of cascade-deleting memories.

---

## Ticket `MOR-001`: Domain Entities & Zod Validation Schemas

- **Dependencies:** None (Phase 0.5 complete)
- **Exact Files Expected to Change:**
  - `src/domain/entities/index.ts`
  - `src/domain/schemas/index.ts`
  - `src/testing/__tests__/schemas.test.ts` (unit tests)
- **Domain Contract:**
  - Export union types:
    - `MemoryKind = 'note' | 'decision' | 'blocker' | 'learning' | 'next_step' | 'resource'`
    - `MemoryStatus = 'active' | 'resolved' | 'completed' | 'archived'`
    - `MemoryReviewStatus = 'approved' | 'draft' | 'rejected'`
    - `MemoryImportance = 'low' | 'normal' | 'high'`
    - `MemorySourceType = 'manual' | 'timer' | 'voice' | 'link' | 'document' | 'ai_smart_capture' | 'github_import'`
    - `MemoryRelationType = 'resolves' | 'blocks' | 'relates_to' | 'derived_from' | 'supersedes' | 'follows_up' | 'evidences'`
    - `AiArtifactType = 'project_summary' | 'ask_answer' | 'smart_capture_preview'`
    - `AiArtifactStatus = 'draft' | 'saved' | 'dismissed'`
  - Extend `SyncEntityType` with `'memory_sources' | 'memory_items' | 'memory_relations' | 'ai_artifacts'`.
  - Export interfaces `MemorySource`, `MemoryItem`, `MemoryRelation`, `AiArtifact`, `MemoryItemWithRelations` matching [`work-memory-domain-model.md`](./work-memory-domain-model.md).
- **Validation Contract (`schemas/index.ts`):**
  - `memoryCaptureSchema`: validates `kind`, `title` (trimmed `1..200`), `body` (`<= 8000`), `memoryDate` (`YYYY-MM-DD`), `importance`, `projectId`/`activityId`/`timeSessionId`/`dailyNoteId` (nullable UUID), `resourceUrl` (if present: `<= 2000`, scheme allowlist `http://`, `https://`, `file://`, `doc://`; required when `kind === 'resource'` and `body` trimmed is empty), `tags` (`string[]`, max 10 items, each `1..32` chars).
  - `memoryUpdateSchema`: validates editable fields + `status` transitions per `kind` (`blocker` allows `'active'|'resolved'|'archived'`; `next_step` allows `'active'|'completed'|'archived'`; others `'active'|'archived'`).
  - `memoryRelationSchema`: validates `fromMemoryId !== toMemoryId` and XOR (`toMemoryId` vs `toActivityId`).
- **Database / Sync Implications:** None yet (pure TypeScript types & Zod).
- **Acceptance Criteria & Tests:** `npm run typecheck` passes; `schemas.test.ts` covers valid/invalid kinds, URL scheme rejection (`javascript:`), status-per-kind rules, tag limits, and self-loop rejection.

---

## Ticket `MOR-002`: SQLite Migrations v4 & v5 (Additive Tables + Guarded FTS5)

- **Dependencies:** `MOR-001`
- **Exact Files Expected to Change:**
  - `src/infrastructure/sqlite/migrations.ts`
  - `src/infrastructure/sqlite/database.ts` (helper `hasFts5Support(db)` / non-fatal FTS5 probe)
  - `src/testing/__tests__/sqlite-integration.test.ts` (or new `memory-migration.test.ts`)
- **Database Implications:**
  - **Migration v4 (`work_memory_schema`):**
    - `CREATE TABLE IF NOT EXISTS memory_sources (...)` + `idx_memory_sources_user_dedup`, `idx_memory_sources_user_hash`, `idx_memory_sources_user_updated`.
    - `CREATE TABLE IF NOT EXISTS memory_items (...)` with `CHECK` constraints matching PostgreSQL + FKs (`project_id ON DELETE SET NULL`, `activity_id ON DELETE SET NULL`, `time_session_id ON DELETE SET NULL`, `daily_note_id ON DELETE SET NULL`, `source_id ON DELETE SET NULL`) + 5 indexes.
    - `CREATE TABLE IF NOT EXISTS memory_relations (...)` with XOR & self-loop `CHECK` constraints + unique partial indexes + lookup indexes.
    - `CREATE TABLE IF NOT EXISTS ai_artifacts (...)` + indexes.
  - **Migration v5 (`work_memory_search_fts`):**
    - Probe FTS5 availability (`CREATE VIRTUAL TABLE temp._fts5_probe USING fts5(x); DROP TABLE temp._fts5_probe;`).
    - If supported, create `memory_items_fts` (`unicode61`) + `AFTER INSERT`, `AFTER UPDATE`, `AFTER DELETE` triggers indexing `deleted_at IS NULL AND review_status = 'approved'`, plus backfill `INSERT` for any existing approved rows.
    - If unsupported (e.g., default Web `wa-sqlite`), catch gracefully and record v5 as applied without failing startup.
- **Account Isolation:** All 4 tables carry `user_id TEXT NOT NULL`; all indexes lead with `user_id`; `memory_items_fts` stores `user_id UNINDEXED` and queries always `JOIN memory_items m ON m.id = fts.item_id WHERE m.user_id = ?`.
- **Rollback / Recovery:** Strictly additive (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`). Existing v1–v3 tables remain completely untouched.
- **Tests:**
  - Fresh v1 → v5 migration on `createInMemorySqliteExecutor()`.
  - Seeded v1–v3 database upgraded to v4–v5 preserves 100% of existing projects, activities, sessions, notes, reports, and reminders.
  - Verify `memory_sources` dedup unique index rejects duplicate active `(user_id, source_type, external_id)`.
  - Verify `memory_relations` rejects self-loop and dual-target rows.

---

## Ticket `MOR-003`: Supabase Migrations (`0003` & `0004`) + RLS + `delete_own_account()`

- **Dependencies:** `MOR-001`
- **Exact Files Expected to Change:**
  - `supabase/migrations/0003_work_memory_schema.sql`
  - `supabase/migrations/0004_work_memory_rls_and_functions.sql`
  - `src/testing/__tests__/security.test.ts`
- **Database Implications:**
  - `0003`: Create `public.memory_sources`, `public.memory_items`, `public.memory_relations`, `public.ai_artifacts`, `public.ai_usage_daily` (`user_id`, `usage_date`, `request_count`, `PRIMARY KEY (user_id, usage_date)`), plus indexes and `GIN` `tsvector` index on `memory_items`.
  - `0004`:
    - Attach `public.set_updated_at()` `BEFORE UPDATE` triggers to the 4 synced tables.
    - Enable & **FORCE** RLS (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`) on all 5 new tables (`SELECT/INSERT/UPDATE/DELETE` `auth.uid() = user_id` on the 4 synced tables; `SELECT` only `auth.uid() = user_id` on `ai_usage_daily`).
    - Add cross-user FK validation `BEFORE INSERT OR UPDATE` trigger on `memory_items` and `memory_relations` verifying referenced `project_id`, `activity_id`, `time_session_id`, `daily_note_id`, `source_id`, `from_memory_id`, `to_memory_id` belong to `NEW.user_id`.
    - Update `public.delete_own_account()` to delete `ai_artifacts`, `memory_relations`, `memory_items`, `memory_sources`, `ai_usage_daily` for `v_uid` **before** deleting `time_sessions`, `activities`, `projects`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata`, `profiles`, `auth.users`.
- **Account Isolation:** Enforced at PostgreSQL RLS + cross-user FK trigger + `delete_own_account()`.
- **Rollback / Recovery:** Additive tables; `delete_own_account()` can be reverted to `0002` definition if needed; never drop user tables on rollback.
- **Tests:** Extend `security.test.ts` to assert `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, all 4 policies on all 4 new synced tables, `ai_usage_daily` select-only RLS, and `delete_own_account` cleanup order.

---

## Ticket `MOR-004`: `memoryRepository`, `aiArtifactRepository`, Detach-on-Delete & Export v2

- **Dependencies:** `MOR-002`
- **Exact Files Expected to Change:**
  - `src/infrastructure/sqlite/repositories/memoryRepository.ts` (NEW)
  - `src/infrastructure/sqlite/repositories/aiArtifactRepository.ts` (NEW)
  - `src/infrastructure/sqlite/repositories/activityRepository.ts` (ADR-002: detach `activity_id` on softDelete; optional explicit `deleteTemporaryNoteIds`)
  - `src/infrastructure/sqlite/repositories/projectRepository.ts` (extend stats or add `listWithBrainStats`)
  - `src/infrastructure/export/dataExporter.ts` (bump `schema_version: 2`, add 4 new tables)
  - `src/infrastructure/auth/authSession.ts` (purge 4 new tables in `deleteAccount`)
  - `src/testing/__tests__/memory-sqlite-integration.test.ts` (NEW)
- **Repository Contract:**
  - `memoryRepository`: `create`, `createDraftBatch`, `approveDrafts`, `getById`, `listTimeline`, `listByActivity`, `listForProjectBrain`, `listPendingDrafts`, `update`, `setStatus`, `softDelete`, `restoreDeleted`, `createRelation`, `softDeleteRelation`, `findSourceByExternalId`, `searchMemories` (FTS5 with safe query sanitizer + automatic `LIKE` fallback).
  - Every write uses `db.withTransactionAsync(...)` + `enqueueOutboxMutation(...)` + `version` bump + UTC ISO `updated_at`.
  - `activityRepository.softDelete(userId, activityId, opts?)`: detaches `activity_id = NULL` on all non-deleted `memory_items` where `activity_id = ? AND user_id = ?` and enqueues outbox updates for each detached memory item; if `opts?.deleteTemporaryNoteIds` is provided, verifies each ID is `kind = 'note' AND activity_id = activityId AND user_id = userId` before soft-deleting it.
- **Account Isolation:** Every SQL query filters `user_id = ?`. `deleteAccount` deletes child memory tables before parent tables.
- **Tests:** Integration tests for Memory CRUD, 1:N activity linking, ADR-002 detach-on-activity-delete (preserving decisions/blockers/learnings/resources), relation creation, source dedup, FTS5 search + forced `LIKE` fallback path, User A vs. User B isolation, Export v2, and `deleteAccount` zero-leak verification.

---

## Ticket `MOR-005`: Sync Engine & Sync Policy Hardening + Work Memory Sync

- **Dependencies:** `MOR-003`, `MOR-004`
- **Exact Files Expected to Change:**
  - `src/domain/services/syncPolicy.ts`
  - `src/infrastructure/sync/syncEngine.ts`
  - `src/infrastructure/sqlite/repositories/outboxHelper.ts`
  - `src/infrastructure/sqlite/repositories/notesAndReportsRepository.ts` (dead-letter count/list helpers; no UI yet)
  - `src/features/shared/useAuthAndSync.tsx`
  - `src/testing/__tests__/sync-policy.test.ts`, `src/testing/__tests__/sync-engine.test.ts`, `src/testing/__tests__/notification-settings.test.tsx` (test-baseline hygiene fix)
- **Sync & Remediation Contract (implements [`sync-risk-remediation-plan.md`](./sync-risk-remediation-plan.md)):**
  1. Extend `SYNC_ENTITY_ORDER` & `PULL_TABLES` (`1..7` existing, `8: memory_sources`, `9: memory_items`, `10: memory_relations`, `11: ai_artifacts`).
  2. Parse SQLite JSON strings (`metadata_json`, `tags_json`, `citations_json`) to objects/arrays on push (`normalizePayloadForPostgres`) and stringify on pull (`applyRemoteRowToSqlite`).
  3. **P0-1 Fix:** Add `AND ${ownerCol} = ?` to local pull queries; validate `remoteOwner === userId` inside `applyRemoteRowToSqlite` + `ON CONFLICT(id) DO UPDATE ... WHERE ${table}.${ownerCol} = excluded.${ownerCol}`; re-verify active session/abort token immediately before committing pull transaction.
  4. **P0-2 Fix:** In `resolveConflict('keep_local')`, read latest local row, bump local SQLite `version` & `updated_at` inside transaction, and route through `enqueueOutboxMutation()` (no duplicate outbox rows).
  5. **P1 Prep:** Supersede any stale `'dead_letter'` row in `enqueueOutboxMutation`, expose `getDeadLetterCount` / `listDeadLetterItems` / `retryDeadLetterItem` / `discardDeadLetterItem` repository/sync methods.
  6. **Upgrade Cursor Bootstrap:** Track `memory_sync_bootstrapped` so existing v3→v4 users pull older cloud memory records (`1970-01-01T00:00:00.000Z`) once after upgrading without losing their main sync cursor.
  7. **Invalidate Queries:** Update `useAuthAndSync.tsx` `invalidateForEntities` for `memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts`.
- **Tests:**
  - `sync-policy.test.ts`: dependency ordering (`memory_sources < memory_items < memory_relations`).
  - `sync-engine.test.ts`: push/pull of all 4 new tables with `jsonb` round-trip; P0-1 cross-user remote payload rejection & account-switch abort; P0-2 `keep_local` version parity + single coalesced outbox entry + post-conflict local edit; P1 dead-letter retry/supersede; upgrade cursor bootstrap pull.
  - `notification-settings.test.tsx`: mock `profileRepository.updateProfile` / timezone and ensure deterministic clean run.
