# Morrow — Product Improvement & Optimization Roadmap

**Generated:** 2026-12-05  
**Scope:** Full repository audit across navigation, React Native UI/UX, Zustand & TanStack Query, SQLite local-first repositories, Supabase sync & auth, timer engine, notifications, accessibility, security, and automated tests.

**Severity Definitions:**
- **P0:** Data loss risk, security/privacy leak, broken core workflow, or unhandled crash/promise rejection.
- **P1:** Major performance bottleneck, frame drop / unnecessary render loop, missing loading/error recovery, or high-friction UX/accessibility barrier.
- **P2:** Important productivity enhancement, list virtualization/pagination, form ergonomics, or visual/haptic consistency.
- **P3:** Optional quality-of-life and visual polish.

---

## P0 — Critical Data Integrity, Error Safety & Core Workflow Fixes

| ID | Area | Issue & Exact Location | Root Cause & Impact | Target Batch | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **P0-1** | SQLite Integrity | `PRAGMA foreign_keys = ON` only runs inside migration v1 (`src/infrastructure/sqlite/database.ts`, `migrations.ts`) | SQLite `foreign_keys` is per-connection; subsequent app launches open `morrow.db` with `foreign_keys = OFF`, silently disabling `ON DELETE CASCADE` / `SET NULL` guarantees. Also lacks `WAL` journal mode and `busy_timeout`. | Batch 1 | **Done** |
| **P0-2** | Unhandled Write Rejections | Missing `try/catch` or inline recovery in `app/project/form.tsx`, `app/activity/manual.tsx`, `app/reports/editor.tsx`, `app/(onboarding)/first-project.tsx`, `app/(tabs)/today.tsx`, `app/timer/index.tsx`, `app/activity/[id].tsx`, `app/project/[id].tsx`, `app/settings/index.tsx`, `app/settings/notifications.tsx` | SQLite/async errors silently reject or hang without showing an `ErrorState` or warning toast to the user. | Batch 1–3 | **Done** |
| **P0-3** | Daily Reflection Safety | `app/reflection/[date].tsx` ignores `noteQuery.isError`, lacks autosave `try/catch`, and remounts `ReflectionEditorForm` on first UUID creation | Failed fetch renders empty fields (risking overwriting existing notes on edit); first autosave shifts `key` from `new-<date>` to UUID while typing; inline `onSaved` resets the 500ms debounce on parent re-renders. | Batch 1 | **Done** |
| **P0-4** | Sync Reliability & Outbox Atomicity | `src/infrastructure/sync/syncEngine.ts` runs unbatched pull SQLite queries outside a transaction; push loop keeps retrying child mutations after transport failure | Pulling many remote rows performs 3–5 unbatched SQLite reads/writes per row without `withTransactionAsync`. Pushing offline items during mid-sync network loss hammers failing endpoints and burns attempts toward `dead_letter`. | Batch 1 | **Done** |
| **P0-5** | Misleading Auth Action | `app/(auth)/auth.tsx` Google button shows `"Opening Google authentication..."` without executing an OAuth flow | If `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is populated unexpectedly, tapping Google Sign-In misleads the user without authenticating. | Batch 1 | **Done** |
| **P0-6** | Undo Cache Inconsistency | `app/activity/[id].tsx` Undo handler omits `['projects']` & `['calendarCounts']` invalidation | Restoring a deleted activity leaves project totals and calendar activity dots stale. | Batch 1 | **Done** |

---

## P1 — Major Performance, Accessibility & UX Problems

| ID | Area | Issue & Exact Location | Impact & Resolution | Target Batch | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **P1-1** | Timer Tick Render Storm | `app/(tabs)/today.tsx` and `app/timer/index.tsx` hold `nowMs` + `setInterval(1000)` at screen root, recomputing intervals & re-rendering full lists 60x/min | Extract isolated `<ActiveTimerLiveClock />` components that own `nowMs` and pause ticks when backgrounded/unfocused; memoize `trackedStats` on `TodayScreen`. | Batch 2 | **Done** |
| **P1-2** | Context Provider Churn | `src/features/shared/useAuthAndSync.tsx` passes un-memoized `AuthContext.Provider` value, triggers duplicate startup syncs (`setTimeout` + initial `NetInfo`), and calls `invalidateQueries()` globally | Memoize provider value; coalesce startup sync & ignore redundant `TOKEN_REFRESHED` user resets; invalidate only affected entity keys (`projects`, `activities`, `today`, `dailyNote`, `savedReports`, `reminders`, `calendarCounts`, `syncConflicts`). | Batch 1 | **Done** |
| **P1-3** | Missing Persistent Timer Bar | Active timer banner only renders on `app/(tabs)/today.tsx`; invisible on `Journal`, `Reports`, `Projects`, `Calendar` | Add a compact self-ticking `MiniTimerBar` above `FloatingDock` in `app/(tabs)/_layout.tsx` for quick status & pause/resume across all tabs. | Batch 2 | **Done** |
| **P1-4** | Global Search Virtualization & Cap | `app/search/index.tsx` loads 4 queries on mount (hard-capped at `limit: 200` activities), omits `isLoading`/`isError`, and renders `.map()` inside `ScrollView` | Move to debounced SQLite search (`activityRepository.listTimeline`, SQLite note/report filtering), render via `FlatList` with section headers, show scope counts, and surface `LoadingSkeleton` / `ErrorState`. | Batch 2 | **Done** |
| **P1-5** | Missing Loading & Error States | `app/timer/index.tsx`, `app/project/form.tsx`, `app/search/index.tsx`, `app/settings/notifications.tsx`, `app/reports/daily.tsx`, `app/reports/weekly.tsx`, `app/journal/calendar.tsx`, `app/activity/edit/[id].tsx` | Add explicit `LoadingSkeleton` + `ErrorState` with `onRetry` so loading never flashes empty states and SQLite errors never spin indefinitely. | Batch 2–3 | **Done** |
| **P1-6** | BottomSheet Keyboard Clipping & Toast Layering | `src/design-system/components/Layout.tsx` `BottomSheet` lacks internal `ScrollView`; `ToastHost` can hide behind `Modal` sheets | Make `BottomSheet` body scrollable with `keyboardShouldPersistTaps="handled"`; add accessible toast dismiss/action buttons cleanly positioned. *(Note: `ToastHost` inside native `Modal` remains covered when modals are open by design on Android; in-sheet validation renders inline inside `CaptureSheet`.)* | Batch 2 | **Done** |
| **P1-7** | Dead Reduced-Motion Hook | `src/shared/hooks/useReducedMotionPreference.ts` is unused across Stack/Modal/Skeleton transitions | Connect `useReducedMotionPreference()` to Stack animations, `BottomSheet`, `ConfirmDialog`, and transitions. | Batch 2 | **Done** |
| **P1-8** | Accessibility Contrast & Touch Targets | Light-mode `muted` (`#85867D`) fails WCAG AA 4.5:1 on `#F5F4EF` / `#EAE9E1`; bare `<Text onPress>` controls in `search/index.tsx`; sub-44dp chips/buttons; color-only password rules in `auth.tsx` / `reset.tsx` | Darken `LIGHT_COLORS.muted` to `#63645C` and `primaryOlive` to `#626850` (WCAG AA compliant while preserving warm olive-stone tone); enforce >= 44dp press targets, explicit `✓ / ○` password checks, formatted spoken durations in `ActivityRow`, and proper `accessibilityRole="header"` / `progressbar` / `radiogroup`. | Batch 3 | **Done** |
| **P1-9** | Reports Navigation & Archive Gaps | `app/(tabs)/reports.tsx` ignores subsequent `projectId` route param updates and hides Saved Reports; `daily.tsx` loads entire historical DB via `listAllRaw` | Sync `initialProjectId` in `ReportsOverviewScreen`; surface **Saved Reports** archive card section; add `activityRepository.listRangeRaw` scoped to report date ranges. | Batch 3 | **Done** |
| **P1-10** | Onboarding Reminder Permission Sync & Guardrails | `app/(onboarding)/preferences.tsx` / `auth.tsx` save `daily_log.enabled = true` without requesting OS notification permission or scheduling; Settings sign-out lacks unsynced outbox warning; Report Editor lacks Back discard dialog | Request notification permission contextually + sync schedules when onboarding completes with reminder enabled; warn before signing out with pending outbox items; add Back discard guard & Reset confirm in `app/reports/editor.tsx`; refresh notification permission status on `AppState` resume. | Batch 3 | **Done** |

---

## P2 — Productivity, Query Scaling & UX Polish

| ID | Area | Issue & Enhancement | Target Batch | Status |
| :--- | :--- | :--- | :--- | :---: |
| **P2-1** | SQLite Query & Index Scaling | Add migration v3 partial/composite indexes for `deleted_at IS NULL` & unresolved `sync_conflicts`; eliminate full-table `projects` fetch in `hydrateActivities`; coalesce redundant pending outbox updates for the same `(user_id, entity_type, entity_id)` in `outboxHelper.ts` | Batch 1 | **Done** |
| **P2-2** | Debounced Filtering & List Memoization | Add `useDebouncedValue` hook for Journal/Projects/Search filtering; wrap `DateHeader`, `ActivityRow`, `ProjectRow` in `React.memo`; tune `FlatList` windowing & `keyboardDismissMode="on-drag"` | Batch 2 | **Done** |
| **P2-3** | Input Ergonomics & Validation | Add `forwardRef` & accessibility props to `TextField`/`TextArea`; fix blank/invalid duration silently coercing to `0` in `manual.tsx` & `edit/[id].tsx`; add quick `"Today"`/`"Yesterday"` chips in Manual Entry + `"Jump to Today"` / `"This week"` in Calendar/Reports; validate Settings display name via Zod | Batch 3 | **Done** *(Native DateTimePicker wheel left for future P3 enhancement)* |
| **P2-4** | Journal & Project Productivity | Add `All / Completed / In progress` status filter chips in `JournalTimelineScreen`; add quick `"Log time"` + activity count badge on `ProjectDetailScreen`; `EmptyState` action CTAs across Reports & Calendar | Batch 3 | **Done** |
| **P2-5** | Consistent Haptics & Purposeful Motion | Add missing haptics for Timer Start/Pause/Resume/Discard, manual/edit/project Save, theme radio switches, Dock tab switches, and destructive deletes | Batch 2–3 | **Done** |

---

## P3 — Optional Future Enhancements

- Native Google OAuth (`expo-auth-session` / `@react-native-google-signin/google-signin`) configuration when Android/Web OAuth client IDs are provisioned.
- Today screen collapsible `"Open threads from earlier"` card surfacing recent uncompleted `in_progress` activities.
- Multi-device end-to-end Maestro runs (`.maestro/flows/core_e2e_journey.yaml`) once an Android emulator / `adb` workstation is attached alongside the existing **EAS Development Build (`com.morrow.app.dev`)**.

---

## Release & EAS Build Reconciliation (2026-12-05)

- **Existing Development Build Status:** EAS project `codeswithrakibs-team/morrow` (`a137af03-f32a-4d7e-9dfb-84fae96d2141`) is linked, development cloud environment variables are configured, `eas project:info` succeeded, and the Android Development APK (`com.morrow.app.dev`) is installed on **realme 5i (Android 10)** with auth session restoration verified across close/reopen.
- **Post-Build Changes:** All P0/P1/P2 roadmap fixes, SQLite v3 migration, and regression fixes are pure JS/TS (`package.json`, `app.config.ts`, and `eas.json` did not change after the APK build). A new EAS build is **not** required to verify these improvements via `npm run start:dev-client`.
