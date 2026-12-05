# Morrow — Performance Audit & Optimizations

**Last Updated:** 2026-12-05  
**Scope:** React Native rendering, timer tick isolation, SQLite schema/query optimization, Supabase sync & TanStack Query caching, and Android lifecycle behavior.

---

## 1. React Native Rendering & Timer Isolation

### Identified Problems
1. **Whole-screen 1-second timer tick loop:** `app/(tabs)/today.tsx` and `app/timer/index.tsx` previously stored `nowMs` state in the root screen component with `setInterval(..., 1000)` depending on the entire active-timer object (`[activeCtx]` / `[ctx]`). While timing, the entire `TodayScreen` (summary card, greeting, illustration, and all `ActivityRow` items) and `ActiveTimerDetailScreen` re-rendered 60 times per minute, recomputing `calculateNonOverlappingTrackedSeconds` on every tick.
2. **Un-memoized Context & List Rows:** `AuthContext.Provider` (`src/features/shared/useAuthAndSync.tsx`) recreated its value object on every render; `DateHeader`, `ActivityRow`, and `ProjectRow` (`src/design-system/components/Lists.tsx`) were un-memoized; `CaptureSheet` subscribed to the full `captureDraft` object.
3. **Unvirtualized Global Search & Un-debounced Filtering:** `app/search/index.tsx` mounted 4 queries on open (`limit: 200` activities + all projects/notes/reports) and filtered in memory inside a `ScrollView` on every keystroke; `journal.tsx` and `projects.tsx` queried SQLite on every keystroke without debouncing.

### Implemented Optimizations
- **Isolated Self-Ticking Components (`src/features/timer/ActiveTimerTicker.tsx`):**
  - Added `useLiveTimerNowMs(isRunning)` gated by `useFocusEffect` and `AppState.addEventListener('change', ...)` so timer intervals stop completely when navigating away or backgrounding Android.
  - Added `React.memo`-wrapped `ActiveTimerLiveClock` used by `TodayScreen`, `ActiveTimerDetailScreen`, and the persistent `MiniTimerBar` — isolating 1s re-renders solely to the clock display.
- **Virtualization & Memoization:**
  - Converted `app/(tabs)/today.tsx` and `app/search/index.tsx` to virtualized `FlatList` views with `initialNumToRender`, `maxToRenderPerBatch`, `windowSize`, and stable `keyExtractor`/`renderItem` callbacks.
  - Wrapped `DateHeader`, `ActivityRow`, and `ProjectRow` in `React.memo` (`src/design-system/components/Lists.tsx`).
  - Memoized `trackedStats` in `TodayScreen` and `AuthContext.Provider` value in `src/features/shared/useAuthAndSync.tsx`.
  - Replaced whole-`captureDraft` subscription in `src/features/capture/CaptureSheet.tsx` with primitive field selectors.
- **Debounced Search (`src/shared/hooks/useDebouncedValue.ts`):**
  - Added `useDebouncedValue(..., 180)` across `app/(tabs)/journal.tsx`, `app/(tabs)/projects.tsx`, and `app/search/index.tsx`, replacing eager 200-row client filtering with on-demand SQLite search queries.

---

## 2. SQLite Schema, Query Efficiency & Transactions

### Identified Problems
1. **Per-connection PRAGMAs lost on restart:** `PRAGMA foreign_keys = ON` previously executed only during migration v1 (`migrations.ts`), leaving subsequent cold launches with SQLite `foreign_keys = OFF` and default journal mode.
2. **Missing partial & conflict indexes:** Repeated queries filtering `deleted_at IS NULL` on `activities`, `daily_notes`, `saved_reports`, and unresolved `sync_conflicts` lacked dedicated partial indexes.
3. **Full-table scans during hydration & reports:** `activityRepository.hydrateActivities` queried all rows in `projects` even when hydrating 1–5 activities; `app/reports/daily.tsx` called `listAllRaw` + `dailyNoteRepository.listAll` for the entire history to render 1 day.
4. **Redundant outbox mutations:** Multiple offline updates to the same entity (e.g., timer pause/resume or autosaved reflection) appended duplicate pending rows to `sync_outbox`.

### Implemented Optimizations
- **Connection Initialization (`src/infrastructure/sqlite/database.ts`):** Applied `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and `PRAGMA busy_timeout = 3000` whenever `getDatabase()` opens `morrow.db`, plus `PRAGMA foreign_keys = ON` in `runMigrations()`.
- **Migration v3 (`src/infrastructure/sqlite/migrations.ts`):** Added partial/composite indexes:
  - `idx_activities_user_active_date`
  - `idx_time_sessions_user_status`
  - `idx_daily_notes_user_active`
  - `idx_saved_reports_user_active`
  - `idx_sync_conflicts_user_unresolved`
- **Targeted Queries (`activityRepository.ts`, `notesAndReportsRepository.ts`):**
  - Updated `hydrateActivities` to load only referenced `project_id IN (...)` rows.
  - Added `activityRepository.listRangeRaw(userId, startDate, endDate)` used by `app/reports/daily.tsx`.
  - Added `dailyNoteRepository.search` and `savedReportRepository.search` SQLite `LIKE` queries with `LIMIT`.
- **Outbox Coalescing (`src/infrastructure/sqlite/repositories/outboxHelper.ts`):** Coalesces pending `sync_outbox` mutations for the same `(user_id, entity_type, entity_id)` in-place so reconnect sync only transmits the latest state.

---

## 3. Supabase Sync Engine & Cache Invalidation

### Identified Problems
1. **Startup duplicate syncs & broad invalidation:** `useAuthAndSync.tsx` triggered `triggerSync()` on mount (`setTimeout(..., 0)`) and again immediately on initial `NetInfo` emission; `onAuthStateChange` re-ran `restoreSession()` on `TOKEN_REFRESHED` / `INITIAL_SESSION`; pulled data triggered `queryClient.invalidateQueries()` globally.
2. **Unbatched Pull SQLite I/O & Push retry burn:** `syncEngine.ts` executed separate un-transacted SQLite reads/writes for every pulled row and continued pushing queued items after a network transport failure.

### Implemented Optimizations
- **Batched Transactional Pull & Transport Short-Circuit (`src/infrastructure/sync/syncEngine.ts`):**
  - Fetches pending `(entity_type, entity_id)` outbox keys once before the pull loop.
  - Wraps remote row merges, conflict upserts, and `sync_metadata` updates inside a single `db.withTransactionAsync(...)` transaction.
  - Short-circuits outbox push immediately on transport failures (`Network request failed`, `Failed to fetch`, `timed out`) without burning retry attempts on remaining child rows.
  - Returns `changedEntities` so `AuthAndSyncProvider` invalidates only affected query keys (`invalidateForEntities`).
- **Lifecycle Cooldown & Auth Deduplication (`src/features/shared/useAuthAndSync.tsx`):** Ignores redundant `TOKEN_REFRESHED` / `INITIAL_SESSION` events, compares restored user equality before `setUser`, and avoids duplicate initial/reconnect syncs via `SYNC_COOLDOWN_MS`.

---

## 4. Measurement & Device Profiling Note

- **Verified locally (structural + Jest):** All changes are verified by TypeScript, ESLint, Expo Doctor, and Jest integration suites (including coalesced outbox counts and transport short-circuit assertions).
- **Pending physical Android measurements:** Wall-clock cold-start latency, JS FPS on `realme 5i (Android 10)`, and SQLite query timings under large datasets should be measured on-device using the **EAS Development Build** (`com.morrow.app.dev`).
