# Existing Product Audit (Verified Against Repository)

This audit documents the **verified current state** of the Morrow repository on `2026-12-05`. Every route, table, column, repository method, sync rule, and test reference below was verified directly against source files in `app/`, `src/`, and `supabase/`. Discrepancies between legacy `docs/` files and actual code are explicitly noted.

---

## 1. Tech Stack & Runtime Configuration

Verified from `package.json`, `app.config.ts`, `eas.json`, `tsconfig.json`:
- **Framework:** Expo SDK `~58.1.1`, Expo Router `~58.0.34` (`typedRoutes: true`), React `19.3.0`, React Native `0.88.1`, TypeScript `~6.0.3`.
- **State & Data Fetching:** `@tanstack/react-query` `^5.108.4` (`staleTime: 30s`, `retry: 1` in `app/_layout.tsx`), `zustand` `^5.1.0` (`src/features/shared/uiStore.ts`).
- **Validation & Forms:** `zod` `^4.3.6`, `react-hook-form` `^7.71.0`, `@hookform/resolvers` `^5.2.2`.
- **Local Storage:** `expo-sqlite` `~58.0.18` (`morrow.db`), `expo-secure-store` `~58.0.3` (with `localStorage` fallback on `Platform.OS === 'web'`).
- **Cloud Backend:** `@supabase/supabase-js` `^2.120.0`, `@react-native-community/netinfo` `^12.0.1`.
- **UI & Native Capabilities:** `@expo-google-fonts/geist`, `lucide-react-native`, `react-native-svg`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-safe-area-context`, `expo-notifications`, `expo-haptics`, `expo-clipboard`, `expo-sharing`, `expo-file-system`, `@react-native-community/datetimepicker`.
- **Environment Variants (`app.config.ts`):** `development` (`com.morrow.app.dev`, scheme `morrow-dev`), `staging` (`com.morrow.app.staging`, scheme `morrow-staging`), `production` (`com.morrow.app`, scheme `morrow` or `EXPO_PUBLIC_APP_SCHEME`).
- **Testing:** `jest` `^30.0.0` (`jest-expo` preset), `@testing-library/react-native` `^14.1.1`, Node built-in `node:sqlite` (`DatabaseSync(':memory:')` in `src/testing/nodeSqliteExecutor.ts`).

---

## 2. Existing Routes & Screens (`app/`)

There are **27 route files** (including 3 `_layout` files and 24 screen routes) in `app/`:

| Route File | Screen / Component | Purpose & Verified Behavior |
|---|---|---|
| `app/_layout.tsx` | `RootLayout` | Loads Geist fonts, hydrates device `timeFormatPreference`, wires `AppErrorBoundary`, `GestureHandlerRootView`, `SafeAreaProvider`, `QueryClientProvider`, `AuthAndSyncProvider`, `ThemeProvider`, notification foreground toast listener, global `CaptureSheet`, and `ToastHost`. |
| `app/index.tsx` | `EntryGate` | Auth/onboarding router: redirects to `/(onboarding)/welcome` if no user, `/(onboarding)/first-project` if `!profile?.onboarding_completed`, else `/(tabs)/today`. |
| `app/(onboarding)/welcome.tsx` | `WelcomeScreen` | Hero branding (`Your work, remembered.`), Get Started → `/(onboarding)/preferences`, existing account → `/(auth)/auth?mode=signin`. |
| `app/(onboarding)/preferences.tsx` | `WorkPreferencesScreen` | Captures `workType`, `workingStyle`, `dailyTargetMinutes`, `dailyReminderEnabled` into `uiStore.onboardingDraft` (or directly updates `profileRepository` + `reminderRepository` if already signed in). |
| `app/(onboarding)/first-project.tsx` | `FirstProjectScreen` | Optional first project creation (`projectRepository.create`), marks `profile.onboarding_completed = true`, navigates to `/(tabs)/today`. |
| `app/(auth)/auth.tsx` | `AuthScreen` | Email/password sign-in and sign-up, plus **"Continue on this device"** (`authService.startLocalWorkspace()`) when offline or Supabase is unconfigured; Google OAuth button gated by `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. |
| `app/(auth)/forgot-password.tsx` | `ForgotPasswordScreen` | Sends Supabase password reset email via `authService.sendPasswordReset()`. |
| `app/auth/callback.tsx` | `AuthCallbackScreen` | Handles PKCE `?code=...`, `token_hash`, or session tokens via `authService.completeAuthCallback()`, applies `onboardingDraft`, refreshes session. |
| `app/auth/reset.tsx` | `ResetPasswordScreen` | Verifies recovery deep link, calls `authService.updatePassword()`, signs out, prompts sign-in. |
| `app/(tabs)/_layout.tsx` | `TabsLayout` | Hides native tab bar (`tabBarStyle: { display: 'none' }`), renders custom `FloatingDock` with 4 tabs (`today`, `journal`, `reports`, `projects`) + center capture `+` button + `MiniTimerBar` when `activeTab !== 'today'`. Handles Android back button (closes `CaptureSheet` or returns to `today`). |
| `app/(tabs)/today.tsx` | `TodayScreen` | Top bar (`SyncIndicator`, `/search`, `/settings`), personalized greeting, daily tracked duration & activity count card (using `calculateNonOverlappingTrackedSeconds`), optional progress bar against `daily_target_minutes`, inline Active Timer card with 12h+ abandoned alert, Daily Reflection shortcut (`/reflection/${todayStr}`), and `FlatList` of today's activities (`activityRepository.listByDate`). |
| `app/(tabs)/journal.tsx` | `JournalTimelineScreen` | Chronological grouped activity feed (`activityRepository.listTimeline`) with debounced `LIKE` search (`180ms`), status filter (`all`, `completed`, `in_progress`), project filter chips, sort toggle (`newest`/`oldest`), pagination (`limit` increments of 30), links to `/journal/calendar` and `/search`. |
| `app/(tabs)/projects.tsx` | `ProjectLibraryScreen` | Segmented `Active` / `Archived` tabs, debounced search (`projectRepository.listWithStats`), `+ New` button → `/project/form`, rows navigate to `/project/${item.id}`. |
| `app/(tabs)/reports.tsx` | `ReportsOverviewScreen` | Deterministic period analytics (`This week`, `Last week`, `Last 30 days`) + optional project filter via `buildPeriodReport()`. Includes shortcuts to `/reports/daily` and `/reports/weekly`, bar chart, project breakdown, `Generate & Edit Report` → `/reports/editor`, and `Saved Reports` archive list. |
| `app/project/[id].tsx` | `ProjectDetailScreen` | Displays project metadata, total tracked duration & activity count, CTAs (`Log time` → `/activity/manual?prefillProjectId=...`, `Report` → `/(tabs)/reports?projectId=...`), latest 15 activities (`listTimeline` limit 15), Archive/Restore with Undo toast, and `Delete empty project` (only when `activity_count === 0`). |
| `app/project/form.tsx` | `ProjectFormScreen` | Create or edit project (`name`, `description`, `projectType`, `color`, `status` when editing) with dirty-leave `ConfirmDialog`. |
| `app/activity/[id].tsx` | `ActivityDetailScreen` | Shows activity title, project pill, status pill, date, non-overlapping tracked time, notes (`description`), list of `time_sessions`, `Start timer` on existing activity, Copy/Share summary, Edit → `/activity/edit/${id}`, and Soft Delete with Undo toast (`softDelete` / `restoreDeleted`). |
| `app/activity/edit/[id].tsx` | `EditActivityScreen` | Edits `title`, `projectId`, `activityDate`, `status`, `description`, and optional `overrideDurationMinutes` with optimistic `expectedVersion` conflict check. |
| `app/activity/manual.tsx` | `ManualTimeEntryScreen` | Logs manual activity + completed `TimeSession` using `duration` (minutes + presets) or `time_range` (start/end HH:MM with `useTimePickerPrompt`). Checks overlap via `findOverlappingSessions()` and requires explicit `allowOverlap` checkbox when overlapping. |
| `app/timer/index.tsx` | `ActiveTimerDetailScreen` | Live timestamp-driven timer (`ActiveTimerCenterPanel` + `useLiveTimerNowMs`), Pause/Resume, Stop & Save (with 12h+ "Cap & Save as 2h" option), Discard with `ConfirmDialog`, clock anomaly notice. |
| `app/reflection/[date].tsx` | `DailyReflectionScreen` | 500ms debounced autosave + unmount flush into `daily_notes` (`went_well`, `needs_attention`, `general_note`) for any `YYYY-MM-DD`. |
| `app/journal/calendar.tsx` | `CalendarViewScreen` | 42-day month grid (`getMonthGridDates`) with activity dot indicators (`getMonthActivityCounts`), selected-date activity list, and `Log date` shortcut. |
| `app/reports/daily.tsx` | `DailyReportScreen` | Day stepper (blocks future dates `date >= todayStr`), deterministic `buildDailyReport()`, and `Edit & Share Report` → `/reports/editor`. |
| `app/reports/weekly.tsx` | `WeeklyReportScreen` | Week stepper respecting `profile.week_starts_on`, deterministic `buildPeriodReport()`, daily bar chart, project & highlight breakdown, `Edit & Share Weekly Report`. |
| `app/reports/editor.tsx` | `ReportEditorScreen` | Editable `title` and `editedContent` preserving immutable `generatedContent` baseline (with `Reset to generated baseline` button), Copy, native Share, and Save to `saved_reports`. |
| `app/search/index.tsx` | `GlobalSearchScreen` | Searches across 4 entities (`activities`, `projects`, `notes`, `reports`), scope filter chips, recent searches persisted in `recent_searches` (max 8), highlighted matches in `ActivityRow`. |
| `app/settings/index.tsx` | `ProfileSettingsScreen` | Account card, inline display name edit, daily target chips (`Off`, `4h`, `6h`, `8h`), **Sync Conflicts** resolution UI (`Use server` / `Keep mine`), Appearance & Notifications links, Time format (`system`/`12h`/`24h`), manual `Sync now`, JSON export (`exportAndShareUserData`), Delete account (`DELETE` confirmation), Sign out (warns if `pendingOutboxCount > 0`). |
| `app/settings/appearance.tsx` | `AppearanceScreen` | Live preview + `system` / `light` / `dark` radio selector persisted to `profiles.theme_preference` and `uiStore`. |
| `app/settings/notifications.tsx` | `NotificationPreferencesScreen` | Android notification permission status, device timezone summary, `Send test notification`, `daily_log` and `pending_work` toggles + time pickers, and `quiet_hours` presets/custom window via `useNotificationSettingsController`. |

---

## 3. SQLite Schema & Migration History (`src/infrastructure/sqlite/`)

Connection & runtime setup (`src/infrastructure/sqlite/database.ts`):
- Opens `morrow.db` via `SQLite.openDatabaseAsync('morrow.db')`.
- Serializes transactions using `createTransactionQueue()` to avoid nested `BEGIN` errors in `expo-sqlite`.
- Enforces `PRAGMA foreign_keys = ON;`, `PRAGMA journal_mode = WAL;`, and `PRAGMA busy_timeout = 3000;` on every cold launch.
- Tracks applied versions in `schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at TEXT NOT NULL)`.

Migration history (`src/infrastructure/sqlite/migrations.ts`):
- **Version 1 (`initial_schema`):** Creates 11 tables:
  1. `profiles` (PK `id`, `version`, no `deleted_at`)
  2. `projects` (PK `id`, `user_id`, `status` `'active'|'archived'`, `archived_at`, `version`, `deleted_at`)
  3. `activities` (PK `id`, `user_id`, `project_id REFERENCES projects(id) ON DELETE SET NULL`, `title`, `description`, `activity_date`, `status`, `source`, `version`, `deleted_at`)
  4. `time_sessions` (PK `id`, `user_id`, `activity_id REFERENCES activities(id) ON DELETE CASCADE`, `source`, `status`, `started_at`, `ended_at`, `paused_at`, `accumulated_paused_seconds`, `duration_seconds`, `clock_anomaly`, `version`, `deleted_at`) + partial unique index `idx_one_active_timer_per_user` on `(user_id) WHERE status IN ('running', 'paused') AND deleted_at IS NULL`
  5. `daily_notes` (PK `id`, `user_id`, `note_date`, `went_well`, `needs_attention`, `general_note`, `version`, `deleted_at`) + partial unique index `idx_daily_notes_user_date`
  6. `saved_reports` (PK `id`, `user_id`, `report_type`, `title`, `start_date`, `end_date`, `project_id REFERENCES projects(id) ON DELETE SET NULL`, `generated_content`, `edited_content`, `version`, `deleted_at`)
  7. `reminders` (PK `id`, `user_id`, `type`, `enabled`, `local_time`, `quiet_hours_enabled`, `quiet_start`, `quiet_end`, `version`) + unique index `idx_reminders_user_type`
  8. `sync_metadata` (PK `id`, `user_id UNIQUE`, `last_sync_at`, `sync_cursor`, `updated_at`)
  9. `sync_outbox` (PK `id`, `user_id`, `entity_type`, `entity_id`, `operation`, `payload_json`, `idempotency_key UNIQUE`, `attempts`, `next_retry_at`, `status`, `last_error`, `created_at`)
  10. `sync_conflicts` (PK `id`, `user_id`, `entity_type`, `entity_id`, `local_payload_json`, `server_payload_json`, `detected_at`, `resolved_at`)
  11. `recent_searches` (originally `query TEXT PRIMARY KEY`)
- **Version 2 (`recent_searches_user_scoped_pk`):** Rebuilds `recent_searches` with composite `PRIMARY KEY (user_id, query)` so multiple local accounts on one device do not overwrite each other's recent searches.
- **Version 3 (`performance_indexes`):** Adds partial indexes `idx_activities_user_active_date`, `idx_time_sessions_user_status`, `idx_daily_notes_user_active`, `idx_saved_reports_user_active`, and `idx_sync_conflicts_user_unresolved`.

---

## 4. Supabase Schema, RLS & Migration History (`supabase/migrations/`)

1. **`supabase/migrations/0001_initial_schema.sql`:**
   - Enables `pgcrypto`.
   - Creates 8 PostgreSQL tables matching SQLite entities: `public.profiles` (FK to `auth.users(id) ON DELETE CASCADE`), `public.projects`, `public.activities`, `public.time_sessions`, `public.daily_notes`, `public.saved_reports`, `public.reminders`, `public.sync_metadata`.
   - Enforces strong SQL `CHECK` constraints (`char_length`, enum values, `version >= 1`, `duration_seconds BETWEEN 0 AND 86400`, `ended_at >= started_at`, `end_date >= start_date`, regex on `HH:MM` reminder times).
   - Creates active partial indexes, `updated_at` sync pull indexes, and `idx_one_active_timer_per_user`.

2. **`supabase/migrations/0002_rls_and_functions.sql`:**
   - `public.set_updated_at()` `BEFORE UPDATE` trigger applied to all 8 tables (server-authoritative `updated_at = now()` on every remote write).
   - `public.handle_new_user()` `SECURITY DEFINER` trigger on `auth.users` insert to auto-seed `public.profiles`.
   - `public.prevent_project_hard_delete_with_history()` `BEFORE DELETE` trigger on `public.projects` raising `'PROJECT_HAS_HISTORY: Archive project instead of deleting'` if any `activities` row references `OLD.id`.
   - Enables and **forces** RLS (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`) on all 8 tables, creating 4 policies per table (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) checking `auth.uid() = id` (`profiles`) or `auth.uid() = user_id` (remaining 7 tables).
   - `public.delete_own_account()` `SECURITY DEFINER` RPC deleting child rows in FK-safe order (`time_sessions`, `activities`, `projects`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata`, `profiles`, `auth.users`) for `auth.uid()`, granted strictly to `authenticated`.

> **Verified Doc-vs-Code Drift Note:** Legacy [`docs/architecture/01-system-design.md`](../architecture/01-system-design.md) references RPCs `delete_user_account`, `sync_push_batch`, and `sync_pull_changes`, and [`docs/architecture/06-offline-sync-architecture.md`](../architecture/06-offline-sync-architecture.md) mentions a `"Keep Both (Duplicate)"` conflict option. Neither exists in the actual codebase: the real RPC is `delete_own_account()`, sync uses PostgREST `upsert`/`select`, and `syncEngine.resolveConflict()` supports `'keep_local' | 'use_server'`.

---

## 5. Repository & Service Architecture

- **Domain Layer (`src/domain/`):** Zero React/Expo dependencies.
  - `entities/index.ts`: Core TypeScript interfaces and union types.
  - `schemas/index.ts`: Zod v4 schemas for auth, preferences, projects, quick notes, timer start, manual entry, activity edit, daily notes, and report editor.
  - `services/timerEngine.ts`: Pure timestamp-based `computeSessionElapsed`, `startTimerSession`, `pauseTimerSession`, `resumeTimerSession`, `stopTimerSession` (clamped to `86400s`), `discardTimerSession`, `isSessionPotentiallyAbandoned` (`12h` threshold).
  - `services/intervals.ts`: `mergeTimeIntervals`, `calculateNonOverlappingTrackedSeconds`, `findOverlappingSessions`.
  - `services/reportGenerator.ts`: Deterministic `buildDailyReport` and `buildPeriodReport`.
  - `services/syncPolicy.ts`: `SYNC_ENTITY_ORDER`, `MAX_OUTBOX_ATTEMPTS = 8`, `calculateBackoffSeconds` (max 300s), `sortOutboxByDependency`, `classifyRemoteMerge`.
- **SQLite Repositories (`src/infrastructure/sqlite/repositories/`):**
  - `outboxHelper.ts`: `enqueueOutboxMutation` (coalesces pending outbox entries per `(user_id, entity_type, entity_id)`).
  - `profileRepository.ts`: `getById`, `seedFromRemote`, `ensureProfile`, `updateProfile`.
  - `projectRepository.ts`: `listWithStats` (joins `activities` + completed `time_sessions`), `listAll`, `getById`, `create`, `update`, `archive`, `restore`, `deleteIfEmpty`.
  - `activityRepository.ts`: `hydrateActivities`, `listByDate`, `listTimeline`, `listAllRaw`, `listRangeRaw`, `listSessionsForDate`, `getById`, `getMonthActivityCounts`, `createQuickNote`, `createManualEntry`, `updateActivity` (checks `expectedVersion`), `softDelete`, `restoreDeleted`.
  - `timerRepository.ts`: `getActiveTimer`, `startNewTimer`, `pause`, `resume`, `stopAndSave`, `discard`.
  - `notesAndReportsRepository.ts`: `dailyNoteRepository`, `savedReportRepository`, `reminderRepository`, `searchAndSyncRepository`.
- **Auth, Sync & Infrastructure (`src/infrastructure/`):**
  - `auth/authSession.ts`: Supabase + SecureStore session management, single-flight PKCE `exchangeCodeForSession`, `completeAuthCallback`, `startLocalWorkspace`, `signOut`, `deleteAccount`.
  - `auth/authPolicy.ts`: Environment-aware email verification enforcement (`development`, `staging`, `production`).
  - `auth/authRedirect.ts`: Deep-link URL builders and callback parameter extraction.
  - `supabase/client.ts`: Singleton `createClient` with PKCE and `SecureStore` adapter (only reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
  - `sync/syncEngine.ts`: `syncNow` (single-flight per `userId` via `inFlightSyncs`) and `resolveConflict`.
  - `export/dataExporter.ts`: Builds `MorrowExportPayload` (`schema_version: 1`) from active SQLite rows and shares JSON via `expo-sharing`.
  - `notifications/notificationScheduler.ts`: Serialized schedule sync (`morrow-reminders` Android channel), quiet-hours filtering, contextual permissions, test notification.
  - `preferences/devicePreferences.ts`: `SecureStore` persistence for `timeFormatPreference`.
- **Feature Layer (`src/features/`):**
  - `shared/useAuthAndSync.tsx`: `AuthAndSyncProvider` managing auth state, `NetInfo` reconnect sync, `AppState` foreground sync (`SYNC_COOLDOWN_MS = 1500`), React Query invalidation, and `signOut`.
  - `shared/uiStore.ts`: Zustand store for `themePreference`, `timeFormatPreference`, `captureSheetOpen`, `captureDraft`, `onboardingDraft`, `toasts`.
  - `capture/CaptureSheet.tsx`: Global bottom sheet with 3 modes (`quick_note`, `start_timer`, `manual`).
  - `timer/ActiveTimerTicker.tsx`: Isolated 1-second foreground ticker (`useLiveTimerNowMs`, `ActiveTimerLiveClock`, `MiniTimerBar`).
  - `notifications/useNotificationSettingsController.ts`: Optimistic queue + debounced sync controller for reminder settings.

---

## 6. Offline Outbox, Sync Lifecycle & Verified Edge Cases

### Current Sync Flow
1. Every repository write executes inside `db.withTransactionAsync(...)`: mutates local SQLite table and calls `enqueueOutboxMutation()`.
2. `enqueueOutboxMutation` coalesces into any existing `status = 'pending'` row for `(user_id, entity_type, entity_id)`, resetting `attempts = 0` and assigning a new `idempotency_key`.
3. `syncEngine.syncNow(userId)` checks `isSupabaseConfigured()`, `NetInfo.fetch().isConnected`, and verifies `sessionData.session.user.id === userId`.
4. **Push:** Fetches `pending` outbox items with `next_retry_at <= nowIso`, sorts by `SYNC_ENTITY_ORDER` (`profiles` → `projects` → `activities` → `time_sessions` → `daily_notes` → `saved_reports` → `reminders`), normalizes SQLite integer booleans (`onboarding_completed`, `clock_anomaly`, `enabled`, `quiet_hours_enabled`) to JS booleans, and calls `supabase.from(entity_type).upsert(pgPayload, { onConflict: 'id' })`.
5. **Transport Failure Guard:** If `upsert` fails with a transport error (`network request failed`, `failed to fetch`, `timeout`, `socket`), push aborts immediately so child entities do not burn retry attempts (max 8 attempts → `dead_letter`).
6. **Pull:** Queries each table in `PULL_TABLES` with `.eq(ownerCol, userId).gt('updated_at', cursor).order('updated_at', { ascending: true })` where `cursor = meta?.last_sync_at ?? '1970-01-01T00:00:00.000Z'`.
7. **Merge:** `classifyRemoteMerge()` applies remote if no pending outbox entry exists (and versions/timestamps differ), or inserts/updates `sync_conflicts` if a pending local edit collides with `remoteVersion > localVersion`.
8. **SQLite Apply:** Uses `INSERT ... ON CONFLICT(id) DO UPDATE` so SQLite `ON DELETE CASCADE` / `SET NULL` triggers never fire accidentally on remote updates.

### Verified Gaps & Edge Cases to Address During Evolution
1. **Pull lookup missing `user_id` guard:** `syncEngine.ts` lines 237 & 251 query `SELECT updated_at, version FROM ${table} WHERE id = ?` without `AND user_id = ?` (low risk with UUIDv4, but should be tightened).
2. **`resolveConflict('keep_local')` outbox & version parity:** `syncEngine.resolveConflict` (`keep_local`) inserts directly into `sync_outbox` with `bumpedVersion` without updating the local SQLite table's `version` and `updated_at` columns, and bypasses `enqueueOutboxMutation` coalescing.
3. **`dead_letter` visibility:** Failed outbox items reaching `attempts >= 8` become `status = 'dead_letter'`, which is excluded from `getOutboxCount` (`status IN ('pending', 'processing')`) and currently has no UI retry surface in Settings.
4. **Sign-out behavior:** `authService.signOut()` clears Supabase session and `LOCAL_SESSION_KEY` + React Query cache + `uiStore`, while keeping existing SQLite user rows intact on-device (isolated by `user_id = ?`). Multi-account switching on the same device works via `user_id` scoping, though local storage cleanup policy should be explicit for shared devices.
5. **Timezone / Date alignment:** `activity_date` and `note_date` store local `YYYY-MM-DD`, while `created_at` / `updated_at` store UTC ISO-8601. `sync_metadata.last_sync_at` uses server-assigned `updated_at` (`now()`), which is safe as long as server `set_updated_at()` trigger remains authoritative.

---

## 7. Current Search Implementation

- **No FTS5 today:** Both `JournalTimelineScreen` and `GlobalSearchScreen` execute SQLite `LOWER(col) LIKE '%term%'` queries via `activityRepository.listTimeline`, `projectRepository.listWithStats`, `dailyNoteRepository.search`, and `savedReportRepository.search`.
- **Indexed fields:** `activities.title`, `activities.description`, `projects.name`, `projects.description`, `daily_notes.went_well`, `daily_notes.needs_attention`, `daily_notes.general_note`, `saved_reports.title`, `saved_reports.edited_content`.
- **UX features:** `useDebouncedValue(query, 180)`, scope tabs (`All`, `Activities`, `Projects`, `Reflections`, `Reports`), recent searches in `recent_searches` (capped at 8, scoped by `(user_id, query)`), and substring highlighting in `ActivityRow` (`highlightQuery`).

---

## 8. Existing Reusable UI Components (`src/design-system/`)

- **Tokens & Theme:**
  - `tokens/colors.ts`: `LIGHT_COLORS`, `DARK_COLORS`, `PROJECT_COLORS` (8 muted tones: `olive`, `clay`, `slate`, `moss`, `ochre`, `plum`, `espresso`, `cobalt`), `resolveProjectColor()`.
  - `tokens/spacing.ts`: `SPACING` (`xs: 4` to `4xl: 56`), `RADII` (`subtle: 8`, `input: 14`, `surface: 18`, `sheet: 28`, `pill: 9999`), `TOUCH_TARGET` (`minHeight: 48`), `CONTENT_MAX_WIDTH` (`600`).
  - `tokens/typography.ts`: `FONT_FAMILIES` (Geist 400/500/600/700), `TYPOGRAPHY` (`display`, `h1`, `h2`, `h3`, `bodyLarge`, `body`, `label`, `micro`), `TABULAR_NUMS_STYLE`.
  - `theme/ThemeProvider.tsx`: `ThemeProvider` + `useTheme()`.
- **Components (`src/design-system/components/`):**
  - `Buttons.tsx`: `PrimaryButton`, `SecondaryButton`, `IconButton`, `FilterChip`.
  - `Inputs.tsx`: `TextField`, `TextArea`.
  - `Layout.tsx`: `ScreenHeader`, `ScreenContainer` (max-width 600 centered, keyboard-aware), `BottomSheet` (custom animated `Modal` + `PanResponder` drag/expand/dismiss).
  - `Lists.tsx`: `DateHeader`, `ActivityRow`, `ProjectRow`, `ReportSection`.
  - `Typography.tsx`: `EditorialTitle`, `SectionHeading`, `DurationText`, `TimerDisplay`, `StatDisplay`.
  - `Feedback.tsx`: `EmptyState`, `ErrorState`, `LoadingSkeleton`, `SyncIndicator`, `ConfirmDialog`, `ToastHost`.
  - `TimePickerField.tsx`: `useTimePickerPrompt` (native Android `DateTimePickerAndroid` + `BottomSheet` stepper fallback).
  - `FloatingDock.tsx`: 4-tab + center capture `+` dock with `topSlot` for `MiniTimerBar`.
- **Illustrations:** `BrandIllustration.tsx` (`welcome`, `onboarding`, `projects`, `capture`, `empty-journal`, `empty-search`, `empty-reports`, `saved`, `botanical-bg`) and `BrandMark.tsx`.

---

## 9. Existing Tests & Documentation

- **Test Suites (`src/testing/__tests__/` — 14 files total):**
  - Unit / Policy: `timer-engine.test.ts`, `intervals.test.ts`, `report-generator.test.ts`, `schemas.test.ts`, `sync-policy.test.ts`, `notifications.test.ts`, `security.test.ts`.
  - Integration (with `node:sqlite` in-memory executor): `sqlite-integration.test.ts`, `sync-engine.test.ts`, `auth-flow.test.ts`.
  - Component / Screen / Performance: `components.test.tsx`, `auth-screens.test.tsx`, `notification-settings.test.tsx`, `performance-benchmark.test.tsx`.
  - E2E Spec: `.maestro/flows/core_e2e_journey.yaml` (36-step Maestro journey; Android SDK/emulator is not installed on the current local workstation per `docs/KNOWN-ISSUES.md`).
- **Existing Documentation (`docs/`):**
  - `docs/product/` (`01`–`05`), `docs/architecture/` (`01`–`10`), `docs/design/` (`01`–`06`), `docs/api/`, `docs/planning/`, `docs/quality/`, plus root status logs (`IMPLEMENTATION-STATUS.md`, `KNOWN-ISSUES.md`, `PROGRESS-LOG.md`, `RELEASE-NOTES.md`, `PRIVACY-POLICY.md`).
