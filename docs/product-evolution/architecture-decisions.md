# Architecture Decisions (ADRs)

**Status:** Phase 0.5 Decision Lock  
**Last Updated:** 2026-12-05

---

## ADR-001: Navigation Compatibility
- **Status:** Locked (Phase 0.5)
- **Decision:**
  - Update user-facing tab display labels in `FloatingDock` (`src/design-system/components/FloatingDock.tsx`) and screen headers: **Journal → Memory**, **Reports → Insights**.
  - **Preserve existing route paths initially** (`/(tabs)/today`, `/(tabs)/journal`, `/(tabs)/reports`, `/(tabs)/projects`, `/journal/calendar`, `/reports/daily`, `/reports/weekly`, `/reports/editor`, `/reflection/[date]`, `/search`, `/timer`, `/activity/[id]`, `/project/[id]`).
  - Add Expo Router **redirect aliases** only where new routes explicitly require them (e.g., if `/memory` or `/insights` aliases are introduced later, keep `/(tabs)/journal` and `/(tabs)/reports` functional).
  - Do **not** break notification tap destinations or existing deep links.
- **Rationale:** Preserves `typedRoutes: true` safety, avoids churn across 24 existing screens and `.maestro/` flows during Phase 1–2, and guarantees zero broken links for existing users.
- **Consequences:** Tab labels evolve cleanly in UI (`Today`, `Memory`, `Projects`, `Insights`) while internal route stability is maintained until a deliberate, tested route-alias cleanup is warranted.

---

## ADR-002: Activity Deletion and Memory Preservation
- **Status:** Locked (Phase 0.5)
- **Decision:**
  - Soft-deleting an `Activity` (`activityRepository.softDelete`) **MUST preserve** its linked `memory_items`.
  - When an `Activity` is soft-deleted, **detach `activity_id`** (`activity_id = NULL`) on preserved `memory_items` (incrementing `version`, updating `updated_at`, and enqueuing coalesced outbox mutations inside the same SQLite transaction).
  - **Preserve `project_id`** on detached `memory_items` whenever valid (so Project Brain retains every project decision, learning, blocker, next step, and resource).
  - **Never silently delete** `decision`, `learning`, `blocker`, `next_step`, or `resource` items when an `Activity` is deleted.
  - **Deleting activity-specific temporary notes:** In `ActivityDetailScreen` (`app/activity/[id].tsx`), if the activity has linked `kind = 'note'` items, the delete confirmation dialog may present an **explicit, unchecked-by-default** option (*"Also delete N temporary note(s) attached only to this activity"*); `decision`, `learning`, `blocker`, `next_step`, and `resource` items are never included in bulk activity deletion and can only be deleted individually on `app/memory/[id].tsx`.
- **Rationale:** Solo developers frequently log a quick activity, attach a key architectural decision or blocker, and later delete or merge a duplicate activity/time log. Silently cascade-deleting work memory would destroy high-value project knowledge.
- **Consequences:** `memory_items.activity_id` uses `ON DELETE SET NULL` in both SQLite and PostgreSQL; application-level `softDelete` detaches `activity_id` explicitly and syncs the updated `memory_items` cleanly. (Note: `restoreDeleted` on an activity restores the activity and its `time_sessions`, without resurrecting independently deleted memories.)

---

## ADR-003: Voice Capture
- **Status:** Locked (Phase 0.5)
- **Decision:**
  - **Defer implementation to Phase 4** (`MOR-015`). Do not add audio dependencies or microphone permissions in Phase 1–3.
  - Evaluate Expo SDK 58-compatible **`expo-audio`** (rather than legacy `expo-av`) when entering Phase 4.
  - Keep **recording** (`AudioRecorderPort`), **transcription** (`SpeechTranscriptionPort`), and **AI interpretation** (`AiGatewayPort`) behind replaceable domain/infrastructure adapters.
  - Require **explicit user review** (`review_status = 'draft'` → `'approved'`) before any transcription-derived `memory_items` become authoritative memory in Context Resume, Project Brain, or Search.
  - **Audio retention & deletion requirements:**
    - Capture audio only on explicit user tap inside `CaptureSheet` / Project Brain (never passive/background listening).
    - Store temporary recording strictly in app-private cache (`Paths.cache/voice-<uuid>.m4a`).
    - Delete local temporary audio file immediately upon transcription completion, user cancellation, or sign-out cleanup.
    - Server-side transcription endpoint (`ai-gateway`) processes audio transiently in memory and **must not** persist raw audio files on Supabase Storage unless a separate future opt-in feature is explicitly approved.
- **Rationale:** Isolates native audio permission complexity and STT costs from the Phase 1–3 Work Memory + Project Brain core while locking privacy and review boundaries upfront.
- **Consequences:** `memory_sources` already models `source_type = 'voice'` and `raw_text` (immutable transcript) from Phase 1 without requiring premature native audio dependencies.

---

## ADR-004: AI Quota
- **Status:** Locked (Phase 0.5)
- **Decision:**
  - Proposed initial limit: **30 AI requests per user per UTC day** tracked in `public.ai_usage_daily (user_id, usage_date, request_count)`.
  - Enforce quota **atomically on the server** inside the Supabase Edge Function (`ai-gateway`) before invoking the AI provider (e.g., atomic PostgreSQL upsert/increment checking `request_count < 30` for `(auth.uid(), CURRENT_DATE AT TIME ZONE 'UTC')`).
  - **Mobile clients must never enforce authoritative quota** (client UI may display remaining quota metadata returned by the server for transparency only).
  - **Provider API keys must remain strictly server-side** (Supabase Edge Function secrets; zero `EXPO_PUBLIC_*` AI keys).
  - AI-generated `memory_items` default to **`review_status = 'draft'`** pending explicit user approval; Ask Morrow & Project Intelligence summaries live in **`ai_artifacts`**.
- **Rationale:** Client-side rate limits are trivially bypassed; atomic server-side enforcement protects provider spend and guarantees fair usage without trusting the client.
- **Consequences:** Requires `public.ai_usage_daily` table (`SELECT`-only RLS for owner; writes restricted to server/service role inside Edge Function) and clean `429 RATE_LIMITED` client handling.

---

## ADR-005: Local Workspace
- **Status:** Locked (Phase 0.5)
- **Decision:**
  - Manual capture and **all core Work Memory features** (`memory_items` CRUD, `memory_relations`, Project Brain, deterministic Context Resume, FTS5/LIKE search, deterministic daily/weekly reports, JSON export) **MUST work 100% offline and without AI**.
  - AI must remain strictly **optional**.
  - **Explicitly unavailable features in `local` workspace mode** (no Supabase JWT / unauthenticated device-only session):
    - Smart Capture AI structuring (`Organize with AI`)
    - Ask Morrow AI synthesis
    - Project Intelligence AI brief generation
    - Cloud Voice Transcription
    - Cross-device cloud sync & future server-mediated GitHub OAuth import
  - When a local-workspace user taps an AI action, Morrow displays a calm, non-blocking notice explaining that AI features require signing in to a Morrow cloud account and an active internet connection, while keeping direct manual save and local keyword search immediately accessible.
- **Rationale:** Preserves Morrow's offline-first local-workspace mode (`authService.startLocalWorkspace()`) and enforces zero unauthenticated Edge Function access.
- **Consequences:** Every UI workflow must have a first-class non-AI path; no screen may block on AI availability.

---

## ADR-006: Preserve `activities` & `time_sessions` Alongside `memory_items`
- **Status:** Accepted (Phase 0, Re-confirmed Phase 0.5)
- **Decision:** Keep `activities` and `time_sessions` as the authoritative **work ledger & time-tracking** tables (`timerEngine.ts`, `intervals.ts`). Introduce `memory_items` with nullable `activity_id` and `time_session_id` (`0..N` memories per activity, plus standalone memories).
- **Consequences:** Zero duplicate duration math, zero data migration of historical activities, and clean enrichment of existing work logs.

---

## ADR-007: Single Unified `memory_items` Table
- **Status:** Accepted (Phase 0, Re-confirmed Phase 0.5)
- **Decision:** Model all 6 memory kinds (`note`, `decision`, `blocker`, `learning`, `next_step`, `resource`) in one normalized `memory_items` table discriminated by `kind`, rather than 6 separate tables.
- **Consequences:** Single repository, single FTS5 index, single outbox/sync entity, and unified Memory timeline queries.

---

## ADR-008: Deterministic Context Resume & Project Brain Without AI
- **Status:** Accepted (Phase 0, Re-confirmed Phase 0.5)
- **Decision:** Implement `buildContextResume()` and `buildProjectBrain()` as pure, deterministic TypeScript functions (`src/domain/services/`) over local SQLite records.
- **Consequences:** Sub-10ms offline rendering, deterministic tie-breakers, zero hallucination risk, and zero API cost.

---

## ADR-009: SQLite FTS5 + Keyword `LIKE` Fallback Before Vector Embeddings
- **Status:** Accepted (Phase 0, Re-confirmed Phase 0.5)
- **Decision:** Use SQLite FTS5 (`memory_items_fts`, `unicode61`) probed at runtime with automatic `LOWER(...) LIKE` fallback (required for platforms/builds without FTS5, such as default `expo-sqlite` Web WASM). Defer vector embeddings until demonstrated recall need.
- **Consequences:** 100% offline retrieval, zero embedding sync bloat, and universal cross-platform reliability.

---

## ADR-010: Additive Migrations & Non-Destructive Sync Compatibility
- **Status:** Accepted (Phase 0, Re-confirmed Phase 0.5)
- **Decision:** Use strictly additive SQLite (`v4`, `v5`) and PostgreSQL (`0003`, `0004`) migrations, extend `SYNC_ENTITY_ORDER` / `PULL_TABLES` in FK dependency order, perform a one-time bootstrap pull for the 4 new tables for upgrading users, and remediate P0/P1 sync risks documented in [`sync-risk-remediation-plan.md`](./sync-risk-remediation-plan.md).
- **Consequences:** Seamless zero-loss upgrades for existing users and safe rollback compatibility.
