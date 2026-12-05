# Acceptance Criteria & Testing Strategy

## 1. Functional Acceptance Criteria

| Area | Acceptance Criteria (Must Pass Before Release) |
|---|---|
| **Work Memory CRUD** | User can create, read, update, archive, resolve/complete, soft-delete, and undo-restore `memory_items` across all 6 kinds (`note`, `decision`, `blocker`, `learning`, `next_step`, `resource`) completely offline in `< 50ms`. |
| **Project Ownership** | Every memory and project row carries `user_id`; archiving a project preserves all linked activities, sessions, and memories; deleting a project with activities or memories is blocked (`PROJECT_HAS_HISTORY` or archival guidance). |
| **Multiple Memory Types** | A single `Activity` can attach `0..N` `memory_items` of mixed kinds (e.g., 1 `decision` + 1 `blocker` + 1 `next_step`), and standalone memories can exist with `activity_id = null` and `project_id = null` or a `project_id`. |
| **Memory Relations** | Users can link a `decision` or `note` to `resolve` a `blocker`, link a `resource` to `evidence` a `decision`, or `supersede` an older `decision` without duplicating content or creating self-loops. |
| **Project Brain** | `app/project/[id].tsx` renders all 8 sections (Overview, Work Timeline, Decisions, Blockers, Learnings, Next Steps, Resources, Context Resume) computed strictly from authoritative records without duplicate summary tables. |
| **Context Resume** | Works 100% offline with zero AI; deterministically returns Last Completed Work, Last Session, Unresolved Blockers, Recent Decisions, Pending Next Steps, and Relevant Resources with documented tie-breakers, empty states, draft exclusion, soft-delete exclusion, staleness indicators, and conflict awareness. |
| **Offline Sync** | Offline creates/edits/deletes enqueue coalesced mutations in `sync_outbox`; sync pushes in FK dependency order (`memory_sources` → `memory_items` → `memory_relations`), backs off on transient failures, aborts early on network drop, and preserves `sync_conflicts` without silent overwrite. |
| **Account Isolation** | SQLite queries filter by `user_id`; Supabase RLS (`ENABLE` + `FORCE`) isolates all 4 new tables; cross-user FK links are rejected by PostgreSQL trigger; sign-out clears query cache & UI state; account deletion removes both cloud and local rows. |
| **Search Correctness** | FTS5 (and `LIKE` fallback) matches `memory_items` title, body, and tags scoped to `user_id`, excluding `deleted_at IS NOT NULL` and `review_status = 'draft'` unless explicitly viewing Pending Review. |
| **Hybrid AI Guardrails** | Smart Capture, Ask Morrow, and Project Intelligence never expose AI keys in the mobile app, never overwrite `memory_sources.raw_text` or user records, require explicit approval before drafts become authoritative, verify every citation against retrieved user-owned IDs, and explicitly state when information is not found. |
| **Migration & Rollback** | Existing v3 SQLite users upgrade to v4/v5 with 0 lost rows across `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, and `profiles`. |

---

## 2. Testing Strategy (Separated by Layer)

Preserves the existing Jest + `node:sqlite` + `@testing-library/react-native` + Maestro architecture in `src/testing/` and `.maestro/`.

### Layer A: Unit Tests (`src/testing/__tests__/`, Pure JS / Fast)
Run in Jest with zero SQLite or React Native runtime dependencies:
1. **`memory-schemas.test.ts`:**
   - Validate Zod rules for all 6 memory kinds, status transitions, URL scheme restrictions (`http://`, `https://`, `file://`, `doc://`, rejecting `javascript:`), max text bounds, and `memory_relations` self-loop rejection.
2. **`context-resume.test.ts`:**
   - Test `buildContextResume()` ordering and deterministic tie-breakers across equal `activity_date` / `occurred_at` timestamps.
   - Verify active/paused `time_sessions` outrank completed sessions in `lastSession`; duration-only manual sessions (`started_at = null`) fall back to `created_at`.
   - Verify `deleted_at !== null` and `review_status === 'draft'` records are strictly excluded.
   - Verify superseded decisions are excluded from `recentDecisions`.
   - Verify staleness flags (`7d` open blocker, `14d` pending next step, `14d` dormant project) and `sync_conflicts` warning flag.
   - Verify empty project returns honest empty state (`isEmpty: true`).
3. **`project-brain.test.ts`:**
   - Test `buildProjectBrain()` aggregates non-overlapping duration via `calculateNonOverlappingTrackedSeconds`, groups timeline entries by local date, sorts open vs. resolved blockers, and flags stale `ai_artifacts` when `record.updated_at > artifact.source_snapshot_at`.
4. **`sync-policy.test.ts` (Extended):**
   - Assert `SYNC_ENTITY_ORDER` places `projects < activities < time_sessions` and `memory_sources < memory_items < memory_relations` and `projects < ai_artifacts`.
5. **`ai-citation-verifier.test.ts`:**
   - Verify citations referencing valid retrieved IDs pass; hallucinated UUIDs or another user's IDs are stripped/rejected; responses claiming `found: true` with 0 valid citations fail safely to "could not verify source".
6. **`security.test.ts` (Extended):**
   - Scan `src/` and `app/` to assert zero AI provider keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `EXPO_PUBLIC_*AI*KEY*`) and zero `SUPABASE_SERVICE_ROLE_KEY`.
   - Assert `supabase/migrations/0004_work_memory_rls_and_functions.sql` enables and forces RLS with all 4 CRUD policies on `memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts`, and updates `delete_own_account()`.

### Layer B: Integration Tests (`src/testing/__tests__/`, `node:sqlite` In-Memory + Mocked Edge/Supabase)
1. **`memory-sqlite-integration.test.ts`:**
   - Execute full `SQLITE_MIGRATIONS` (v1 → v5) on `createInMemorySqliteExecutor()`.
   - **Pre-populated v3 → v5 migration test:** Run only v1–v3, seed realistic projects/activities/sessions/notes/reports, then run v4–v5 and assert 100% row preservation + immediate Project Brain & Context Resume generation.
   - **Memory CRUD & 1:N Activity Linking:** Create 1 activity + 4 memories (`decision`, `blocker`, `learning`, `next_step`), update with optimistic version check, resolve blocker (`resolved_at` set), soft-delete & undo-restore.
   - **Account Isolation:** Seed User A and User B; verify User B sees zero memories, relations, sources, drafts, AI artifacts, or search hits belonging to User A.
   - **Source Deduplication:** Insert `memory_sources` with `(user_id, 'link', canonicalUrl)` and verify duplicate lookup returns existing source instead of creating duplicate items.
   - **Search Correctness:** Verify FTS5 (and `LIKE` fallback path explicitly tested) matches title/body/tags, ignores drafts and deleted rows, and respects project/kind filters.
   - **Export & Account Deletion:** Verify `buildUserExportPayload` (`schema_version: 2`) includes all memory tables and `authService.deleteAccount` leaves 0 rows for the user across all tables.
2. **`sync-engine.test.ts` (Extended):**
   - Verify outbox pushes `memory_sources` → `memory_items` → `memory_relations` in strict order; handles `jsonb` ↔ `TEXT` serialization cleanly.
   - Verify transient 503 failure retains outbox item with backoff and transport failure aborts mid-batch without burning retries.
   - Verify pull conflict with pending local edit preserves both snapshots in `sync_conflicts`, and `resolveConflict('keep_local')` updates local version + re-queues outbox cleanly.
   - Verify post-migration bootstrap pull fetches older cloud memories when `last_sync_at` already existed from v3.
3. **`ai-workflows.test.ts` (Component + Service Integration with Mocked `AiGatewayPort`):**
   - **Smart Capture:** Mock Edge response → verify `memory_sources` saved unmodified, drafts stay `review_status = 'draft'`, unchecking 1 draft item excludes it on Approve & Save, and cancelling leaves 0 authoritative memories.
   - **Ask Morrow:** Verify 0 local retrieval hits short-circuit without calling Edge; mocked response with valid citation renders source link; mocked network timeout (`AbortController`) / `429` / `500` transitions to explicit recoverable error state without losing user input.
   - **Draft Approval & Project Intelligence:** Verify `ai_artifacts` stores brief without modifying `memory_items` or `activities`.

### Layer C: Component, Physical-Device & E2E Tests
1. **React Native Testing Library (`*.test.tsx`):**
   - Test upgraded `CaptureSheet` (kind chip switching, active-timer attachment, validation error states), `ProjectDetailScreen` (Context Resume + 8-tab switcher + resolve blocker), `DraftReviewSheet` (approve/reject toggles), and `GlobalSearchScreen` (`Memories` tab + Ask Morrow error fallback).
   - *Note on Jest timeouts:* Keep `@testing-library/react-native` tests focused with isolated query clients and `userEvent`/fake-timer discipline (recall `notification-settings.test.tsx` timed out at 5000ms under heavy parallel worker load).
2. **Physical Android Device / Emulator Tests (`.maestro/` + Manual QA Checklist):**
   - **Offline Airplane-Mode Journey:** Capture Decision + Blocker + Next Step offline → force-close app → reopen → verify Context Resume & Project Brain persist → turn network on → verify `SyncIndicator` drains outbox to `Synced`.
   - **Timer-Derived Wrap-Up:** Start timer → background app 2 minutes → stop & save → log Next Step from wrap-up sheet → verify duration + linked memory in Activity Detail & Project Brain.
   - **Voice Capture & Permission Flow (Physical Device Mic Required):** Deny mic permission → verify calm settings prompt (no crash); grant mic permission → record 5s memo → verify temp `.m4a` file deleted after transcription → edit & approve draft in Review screen.
   - **Two-Device Sync & Conflict:** Edit same `memory_item` offline on Device A and online on Device B → reconnect Device A → verify conflict surfaces in Settings → resolve via `Keep mine` and `Use server`.
   - **Account Switch & Sign-Out:** Sign out with pending outbox → verify warning dialog → sign in as Account B → verify zero Account A memories leak in Today, Memory, Projects, Search, or Context Resume.
