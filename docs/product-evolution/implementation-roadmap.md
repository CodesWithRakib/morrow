# Implementation Roadmap (Dependency-Ordered Tickets)

All tickets are sized for small, verifiable PRs. Do not start implementation during Phase 0.

---

## Phase 1: Work Memory Foundation (Schema, Domain & Sync)

### `MOR-001` — Domain Entities & Zod Validation Schemas
- **Dependencies:** None
- **Files:** `src/domain/entities/index.ts`, `src/domain/schemas/index.ts`
- **Scope:** Add `MemoryKind`, `MemoryStatus`, `MemoryReviewStatus`, `MemoryImportance`, `MemorySourceType`, `MemoryRelationType`, `AiArtifactType`, `AiArtifactStatus`, `MemorySource`, `MemoryItem`, `MemoryRelation`, `AiArtifact`, `MemoryItemWithRelations`, and extend `SyncEntityType`. Add Zod schemas (`memoryCaptureSchema`, `memoryUpdateSchema`, `memoryRelationSchema`, `memorySourceSchema`).
- **Acceptance:** `npm run typecheck` passes; unit tests cover valid/invalid memory kinds, status transitions, URL schemes, and length bounds.

### `MOR-002` — SQLite Migrations v4 & v5 (Additive Tables + FTS5 with Fallback)
- **Dependencies:** `MOR-001`
- **Files:** `src/infrastructure/sqlite/migrations.ts`, `src/infrastructure/sqlite/database.ts`
- **Scope:** Add migration v4 (`memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts` + indexes) and v5 (`memory_items_fts` + triggers, guarded safely if FTS5 is unavailable).
- **Acceptance:** Fresh DB and v3 → v5 upgrade DB both migrate cleanly with zero loss of existing `projects`/`activities`/`time_sessions`; integration test verifies constraints and partial unique dedup index.

### `MOR-003` — Supabase Migrations (`0003` & `0004`) + RLS + `delete_own_account()`
- **Dependencies:** `MOR-001`
- **Files:** `supabase/migrations/0003_work_memory_schema.sql`, `supabase/migrations/0004_work_memory_rls_and_functions.sql`
- **Scope:** Create 4 synced tables + `ai_usage_daily`, `set_updated_at()` triggers, `ENABLE` + `FORCE ROW LEVEL SECURITY` (`SELECT/INSERT/UPDATE/DELETE` policies), cross-user FK validation triggers, and update `delete_own_account()`.
- **Acceptance:** `security.test.ts` updated and passing for all new tables; SQL syntax verified.

### `MOR-004` — `memoryRepository` & `aiArtifactRepository` + Export v2
- **Dependencies:** `MOR-002`
- **Files:** `src/infrastructure/sqlite/repositories/memoryRepository.ts`, `src/infrastructure/sqlite/repositories/aiArtifactRepository.ts`, `src/infrastructure/export/dataExporter.ts`, `src/infrastructure/auth/authSession.ts`
- **Scope:** Implement Memory CRUD, draft batching/approval, soft delete/restore, relations, source deduplication, FTS5/LIKE search, JSON export v2, and full `deleteAccount` cleanup.
- **Acceptance:** Integration tests verify CRUD, activity-to-memory `1:N`, standalone memories, user isolation, dedup index, and export completeness.

### `MOR-005` — Sync Engine & Sync Policy Extension + Hardening
- **Dependencies:** `MOR-003`, `MOR-004`
- **Files:** `src/domain/services/syncPolicy.ts`, `src/infrastructure/sync/syncEngine.ts`, `src/features/shared/useAuthAndSync.tsx`
- **Scope:** Extend `SYNC_ENTITY_ORDER` and `PULL_TABLES` for all 4 new tables; normalize `jsonb` ↔ `TEXT` payloads; bootstrap pull for newly migrated tables; fix `WHERE id = ? AND user_id = ?` on pull and `resolveConflict('keep_local')` local version update; invalidate `['memories']`, `['projectBrain']`, `['contextResume']` on sync pull.
- **Acceptance:** `sync-policy.test.ts` and `sync-engine.test.ts` pass offline create/edit/delete, retry backoff, conflict preservation, and dependency push order (`memory_sources` → `memory_items` → `memory_relations`).

---

## Phase 2: Deterministic Project Brain & Context Resume

### `MOR-006` — Pure `contextResume.ts` & `projectBrain.ts` Domain Services
- **Dependencies:** `MOR-001`
- **Files:** `src/domain/services/contextResume.ts`, `src/domain/services/projectBrain.ts`
- **Scope:** Implement deterministic `buildContextResume()` and `buildProjectBrain()` per specifications (all 6 Context Resume slots, tie-breakers, staleness flags, non-overlapping duration reuse, draft exclusion, conflict flags).
- **Acceptance:** Exhaustive unit tests verify sorting, tie-breakers, empty states, deleted records, draft exclusion, staleness thresholds (7d blocker / 14d next step / 14d dormant), and conflict awareness.

### `MOR-007` — Upgrade `CaptureSheet` & `ActivityDetailScreen` for Work Memory
- **Dependencies:** `MOR-004`, `MOR-005`
- **Files:** `src/features/capture/CaptureSheet.tsx`, `src/features/shared/uiStore.ts`, `app/activity/[id].tsx`, `app/timer/index.tsx`
- **Scope:** Add Work Memory mode/kind chips (`Note`, `Decision`, `Blocker`, `Learning`, `Next Step`, `Resource`), active-timer attachment, `ActivityDetailScreen` linked memories section, and non-blocking post-stop timer wrap-up prompt.
- **Acceptance:** Component tests verify 2-tap memory capture, attaching memory to active timer, and saving multiple memories onto one activity offline.

### `MOR-008` — `ProjectDetailScreen` Evolution into Project Brain + Context Resume
- **Dependencies:** `MOR-006`, `MOR-007`
- **Files:** `app/project/[id].tsx`, `src/features/project-brain/useProjectBrain.ts`, `src/infrastructure/sqlite/repositories/projectRepository.ts`, `app/(tabs)/projects.tsx`
- **Scope:** Render deterministic Context Resume card + section switcher (`Resume`, `Timeline`, `Decisions`, `Blockers`, `Next Steps`, `Learnings`, `Resources`) + inline resolve/complete/start-timer actions + blocker/next-step badges on `ProjectRow`.
- **Acceptance:** Component & integration tests verify all 8 sections, empty states, resolving a blocker, completing a next step, and starting a timer from a next step.

### `MOR-009` — Memory Detail, Relations & Review Queue Screens
- **Dependencies:** `MOR-004`, `MOR-008`
- **Files:** `app/memory/[id].tsx`, `app/memory/review.tsx`
- **Scope:** View/edit any memory item, toggle resolved/completed/archived status, link/unlink `memory_relations` (`resolves`, `evidences`, `supersedes`, `follows_up`), soft delete with Undo, and review/approve/discard `draft` memories.
- **Acceptance:** Integration & component tests verify relation creation, draft approval gate, and Undo soft-delete.

---

## Phase 3: Navigation Consolidation, Today Resume, Unified Memory & Search

### `MOR-010` — 4-Tab Evolution (`Today`, `Memory`, `Projects`, `Insights`)
- **Dependencies:** `MOR-008`, `MOR-009`
- **Files:** `app/(tabs)/_layout.tsx`, `src/design-system/components/FloatingDock.tsx`, `app/(tabs)/today.tsx`, `app/(tabs)/journal.tsx` (evolved/aliased to `memory`), `app/(tabs)/reports.tsx` (evolved/aliased to `insights`)
- **Scope:** Update dock labels (`Today`, `Memory`, `Projects`, `Insights`), add deterministic "Resume Focus" hook to `TodayScreen`, unify Activities + Memories in `Memory` tab with kind filter chips + drafts banner, enrich `Insights` period reports with decisions & blockers (`reportGenerator.ts`).
- **Acceptance:** Navigation & component tests verify tab routing, backward-compatible route handling, and deterministic `Today` resume hook.

### `MOR-011` — Global Search Upgrade (FTS5 + `Memories` Scope)
- **Dependencies:** `MOR-004`, `MOR-010`
- **Files:** `app/search/index.tsx`
- **Scope:** Add `Memories` scope tab backed by `memoryRepository.searchMemories` (FTS5 + `LIKE` fallback), filter chips for memory kinds, and deep links to `/memory/[id]`.
- **Acceptance:** Integration tests verify accurate user-scoped search across activities, memories, projects, reflections, and saved reports (excluding soft-deleted and draft rows).

---

## Phase 4: Hybrid AI Services & Voice Capture

### `MOR-012` — Supabase Edge Function `ai-gateway` & Provider Adapter
- **Dependencies:** `MOR-003`
- **Files:** `supabase/functions/ai-gateway/index.ts`, `supabase/functions/ai-gateway/providers.ts`, `supabase/functions/ai-gateway/prompts.ts`
- **Scope:** Implement JWT-verified Edge Function with provider-agnostic adapter, strict JSON schemas for `smart_capture`, `ask_morrow`, `project_summary`, `transcribe_and_extract`, daily quota enforcement via `ai_usage_daily`, and zero secret leakage.
- **Acceptance:** Server unit/contract tests verify auth rejection (`401`), quota enforcement (`429`), schema validation, and grounded prompt framing.

### `MOR-013` — Mobile AI Service, Citation Verifier & Settings Screen
- **Dependencies:** `MOR-001`, `MOR-012`
- **Files:** `src/domain/services/ai/types.ts`, `src/domain/services/ai/citationVerifier.ts`, `src/infrastructure/ai/supabaseAiClient.ts`, `app/settings/ai.tsx`, `app/settings/index.tsx`
- **Scope:** Implement mobile `AiGatewayPort`, `AbortController` timeouts, single transient retry, citation ID whitelist verifier, AI opt-in preference, and Settings UI.
- **Acceptance:** Unit tests verify hallucinated citation rejection, timeout/abort handling, offline graceful fallback, and zero AI keys in `src/` or `app/`.

### `MOR-014` — Smart Capture, Ask Morrow & Project Intelligence UI
- **Dependencies:** `MOR-009`, `MOR-011`, `MOR-013`
- **Files:** `src/features/capture/CaptureSheet.tsx`, `src/features/capture/DraftReviewSheet.tsx`, `src/features/ai/useAskMorrow.ts`, `app/search/index.tsx`, `app/project/[id].tsx`
- **Scope:** Wire optional "Organize with AI" in `CaptureSheet` → `DraftReviewSheet` approval gate; "Ask Morrow" mode in Search with local retrieval + clickable source citations + explicit "Not found"; "Generate AI Brief" in Project Brain with `ai_artifacts` storage and stale detection.
- **Acceptance:** Component & integration tests verify draft approval requirement, source-linked citations, "Not found" short-circuit, and non-overwrite of user records.

### `MOR-015` — Voice Capture, Transcription & Review Flow
- **Dependencies:** `MOR-004`, `MOR-012`, `MOR-014`
- **Files:** `src/infrastructure/capture/voiceCaptureService.ts`, `src/features/capture/CaptureSheet.tsx`, `app/memory/review.tsx`
- **Scope:** Explicit user-triggered audio recording, upload to Edge transcription, temp cache cleanup, `memory_sources` provenance, and mandatory `DraftReviewSheet` / `app/memory/review.tsx` approval.
- **Acceptance:** Integration/mocked native tests verify permission refusal handling, offline fallback, temp audio cleanup, and draft-before-approved isolation.

---

## Phase 5: Future Extension & Physical-Device QA

### `MOR-016` — User-Authorized GitHub Import Extension
- **Dependencies:** `MOR-004`, `MOR-012`
- **Files:** `supabase/functions/github-import/index.ts`, `app/settings/ai.tsx` (or `integrations`), `app/memory/review.tsx`
- **Scope:** Server-side OAuth token storage, explicit repo selector, manual/authorized import preview mapped to `memory_sources` (`github_import`, `external_id` dedup), and user approval before saving.
- **Acceptance:** Integration tests verify deduplication across repeated imports and strict isolation from unselected repos.

### `MOR-017` — Maestro E2E & Physical Android Device Verification
- **Dependencies:** `MOR-001`–`MOR-015`
- **Files:** `.maestro/flows/work_memory_e2e.yaml`, `docs/android-device-qa-results.md`
- **Scope:** Expand Maestro E2E suite and run physical Android QA across offline capture, Project Brain, Context Resume, voice permission, sync conflicts, and account switching.
- **Acceptance:** Full Maestro journey and physical device checklist pass with zero P0/P1 issues.
