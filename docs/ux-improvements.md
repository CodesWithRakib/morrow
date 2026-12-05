# Morrow — UX, Accessibility & Productivity Improvements

**Last Updated:** 2026-12-05  
**Design System Preserved:** Warm editorial minimalism (stone cream `#F5F4EF`, charcoal `#252720`, olive `#626850`, terracotta `#B8795C`, Geist typography, subtle 1px borders).

---

## 1. UX, Safety & Error Recovery Fixes

1. **Error Recovery Across Write & Read Paths:**
   - Added explicit `try/catch` error banners (`ErrorState`) or warning/danger toasts across `app/project/form.tsx`, `app/activity/manual.tsx`, `app/activity/[id].tsx`, `app/project/[id].tsx`, `app/reports/editor.tsx`, `app/timer/index.tsx`, `app/(tabs)/today.tsx`, `app/settings/index.tsx`, `app/settings/appearance.tsx`, `app/settings/notifications.tsx`, `app/(onboarding)/preferences.tsx`, and `app/(onboarding)/first-project.tsx`.
   - Added `isLoading` (`LoadingSkeleton`) + `isError` (`ErrorState` with Retry) handling on `app/timer/index.tsx`, `app/project/form.tsx`, `app/project/[id].tsx`, `app/search/index.tsx`, `app/settings/notifications.tsx`, `app/reports/daily.tsx`, `app/reports/weekly.tsx`, `app/journal/calendar.tsx`, and `app/activity/edit/[id].tsx`.
2. **Daily Reflection Typing Stability (`app/reflection/[date].tsx`):**
   - Fixed key-based form remount on initial save and stabilized `onSaved` via `useEffect`-synced ref so autosave never interrupts typing or swallows errors.
   - Fixed Undo activity deletion (`app/activity/[id].tsx`) to invalidate `['projects']` and `['calendarCounts']`.
3. **Confirmation Dialogs & Unsynced Warnings:**
   - Added dirty-edit Back discard `ConfirmDialog` in `app/project/form.tsx` and `app/reports/editor.tsx`, plus confirmation before resetting `ReportEditorScreen` to generated baseline.
   - Added **unsynced changes confirmation dialog** (`ConfirmDialog`) on `Sign out` in `app/settings/index.tsx` when `pendingOutboxCount > 0`.
   - Added Undo toast support when archiving a project from `app/project/[id].tsx`.
4. **Keyboard, BottomSheet & Form Validation:**
   - Made `BottomSheet` (`src/design-system/components/Layout.tsx`) scrollable with `keyboardShouldPersistTaps="handled"` so compact Android viewports never clip primary buttons when the keyboard opens.
   - Added `forwardRef`, `accessibilityLabel`, and `accessibilityHint` to `TextField` / `TextArea` (`src/design-system/components/Inputs.tsx`), plus keyboard `"Done"` submit in `CaptureSheet`.
   - Fixed invalid non-numeric input silencing duration to `0` in `app/activity/edit/[id].tsx` and `app/activity/manual.tsx`; added `"Today"` / `"Yesterday"` quick date chips in Manual Entry.
   - Enforced `signupSchema.shape.displayName` validation on inline display-name editing in `app/settings/index.tsx`.
   - Replaced misleading `"Opening Google authentication..."` toast in `app/(auth)/auth.tsx` with accurate native OAuth guidance.

---

## 2. Accessibility & Haptics

1. **WCAG AA Light-Mode Contrast (`src/design-system/tokens/colors.ts`):**
   - Adjusted `LIGHT_COLORS.muted` (`#85867D` -> `#63645C`) and `LIGHT_COLORS.primaryOlive` (`#777C63` -> `#626850`) to meet >= 4.5:1 contrast while preserving the warm olive-stone palette.
2. **Reduced Motion Integration:** Connected `useReducedMotionPreference()` (`src/shared/hooks/useReducedMotionPreference.ts`) to `app/_layout.tsx` Stack transitions, `BottomSheet` (`Layout.tsx`), and `ConfirmDialog` (`Feedback.tsx`).
3. **Screen Reader & Touch-Target Improvements:**
   - Added explicit `✓ / ○` indicators and screen-reader status labels for password requirements in `app/(auth)/auth.tsx` and `app/auth/reset.tsx`.
   - Replaced raw seconds (`"5400 seconds"`) with formatted durations (`"1h 30m"`), time, and status in `ActivityRow` (`src/design-system/components/Lists.tsx`) and enriched `ProjectRow` and `SettingsRow` labels.
   - Replaced bare `<Text onPress>` targets in `app/search/index.tsx` with full `Pressable` cards and a 44dp+ `"Clear"` button; expanded `ToastHost` action target and `CaptureSheet` mode tabs (`>= 44dp`).
   - Added `accessibilityRole="header"`, `progressbar` (with min/max/now values), and `radiogroup` across tabs and settings.
   - Un-nested the Pause/Resume `IconButton` inside Today's active timer card (`app/(tabs)/today.tsx`).
4. **Consistent Haptics:** Added tactile confirmation feedback on Timer Start/Pause/Resume/Discard, Manual/Edit/Project saves, Project delete, Dock tab switches, and Appearance radio selections.

---

## 3. Productivity Enhancements

1. **Persistent Cross-Tab Mini Timer Bar (`src/features/timer/ActiveTimerTicker.tsx`, `app/(tabs)/_layout.tsx`):** Surfaces an active running or paused timer right above `FloatingDock` when viewing `Journal`, `Reports`, or `Projects`, with one-tap navigation to `/timer` and inline Pause/Resume.
2. **Saved Reports Archive (`app/(tabs)/reports.tsx`):** Added a browsable **Saved Reports** list directly on the Reports tab (and fixed subsequent `projectId` route param synchronization when opening Reports from `ProjectDetailScreen`).
3. **Journal Status Filtering (`app/(tabs)/journal.tsx`):** Added `All statuses` / `Completed` / `In progress` filter chips alongside project and search filters.
4. **Quick Period Jumps & Future Guard (`app/journal/calendar.tsx`, `app/reports/daily.tsx`, `app/reports/weekly.tsx`):** Added `"Today"` / `"This week"` header jump chips, disabled future day/week stepping in reports, and added actionable `"Log work for this date"` CTAs on empty states.
5. **Project Detail Quick Actions (`app/project/[id].tsx`):** Added direct `"Log time"` CTA pre-filled with the project ID and activity count context when > 15 activities exist.
6. **Onboarding Reminder Permission Sync (`app/(auth)/auth.tsx`, `app/(onboarding)/preferences.tsx`):** Enabling reminders during onboarding now requests notification permission contextually and schedules notifications immediately when granted; `app/settings/notifications.tsx` refreshes permission status on `AppState` resume from Android System Settings (covering Android 10 manual disablement as well as Android 13+ runtime prompts).
7. **Smooth Debounced Search (`journal.tsx`, `projects.tsx`, `search/index.tsx`):** Added TanStack Query `placeholderData: keepPreviousData` alongside 180ms debounced queries so `LoadingSkeleton` does not flicker between keystrokes.

---

## 4. Notification Settings, Navigation Chrome, Sheet Gestures & Auth UX Overhaul

1. **Notification Delivery Clarity & Test Delivery (`app/settings/notifications.tsx`, `src/infrastructure/notifications/notificationScheduler.ts`, `app/_layout.tsx`):**
   - Added a **Delivery & Status** card explicitly stating that scheduled reminders appear in the Android notification tray (and briefly as a calm foreground toast when Morrow is open), showing live Android system permission status and active schedule count.
   - Added a **Send test notification** action with explicit user feedback when delivery succeeds or when Android system notification permission blocks delivery.
2. **Flicker-Free Notification Switches (`src/features/notifications/useNotificationSettingsController.ts`, `notesAndReportsRepository.ts`):**
   - Eliminated `ON → OFF → ON` Android switch flickering by binding switches to a single React Query cache source of truth updated synchronously on touch before SQLite writes, serializing concurrent toggles via a sequential mutation queue, persisting Quiet Hours atomically across both reminder categories (`upsertQuietHoursAll`), avoiding redundant intermediate `syncReminderSchedules` calls, and rolling back to `lastPersistedRef` only on actual persistence failure.
3. **Customizable 12-Hour / 24-Hour Time Format (`src/shared/utils/dates.ts`, `src/infrastructure/preferences/devicePreferences.ts`, `src/features/shared/uiStore.ts`):**
   - Added `timeFormatPreference` (`System`, `12-hour (AM/PM)`, `24-hour`) persisted in `SecureStore` across restarts without altering stored ISO/24h database formats or adding DB migrations. Applied consistently across `NotificationPreferencesScreen`, `Settings`, `ActivityRow`, `ActivityDetailScreen`, `ActiveTimerDetailScreen`, and `ManualTimeEntryScreen`.
4. **Live Automatic Timezone Clarity & Custom Time Picker (`app/settings/notifications.tsx`, `src/design-system/components/TimePickerField.tsx`):**
   - Displays the device's live IANA timezone and UTC offset (e.g., `Asia/Dhaka (UTC+06:00)`), refreshes on `AppState` resume, updates local profile timezone + reschedules active reminders if timezone changes, and provides native Android TimePicker (`@react-native-community/datetimepicker`, plus cross-platform fallback sheet) for Daily Work Reminder, Pending Work Reminder, and custom Quiet Hours Start/End times.
5. **Active Tab Visibility & Non-Overlapping Bottom Navigation (`src/design-system/components/FloatingDock.tsx`, `app/(tabs)/_layout.tsx`, `today.tsx`, `journal.tsx`, `reports.tsx`, `projects.tsx`):**
   - Added a distinct active-tab olive capsule background, subtle border, stronger icon stroke, and bold olive label on `FloatingDock`.
   - Moved `FloatingDock` (+ `MiniTimerBar`) from an `absolute` overlay into a docked bottom flex footer above Android's `insets.bottom`, eliminating content bleed below/behind the dock, double-applied bottom insets, and `+104`/`+156` dead trailing padding across tabs.
6. **Draggable Snap/Dismiss Bottom Sheet (`src/design-system/components/Layout.tsx`, `src/features/capture/CaptureSheet.tsx`):**
   - Added drag-handle + header `PanResponder` vertical gestures to expand (`92%`), snap back (`80%`), and dismiss downward cleanly while keeping internal `ScrollView` scrolling, Android hardware Back dismissal, `ConfirmDialog` center alerts, and `dismissDisabled={submitting}` active-save protection intact.
7. **Personalized Today Greeting (`app/(tabs)/today.tsx`, `src/shared/utils/dates.ts`):**
   - Uses `formatPersonalizedGreeting(profile?.display_name ?? user?.displayName)` following local device time (`Good morning/afternoon/evening, <FirstName>`), rejecting email addresses, technical IDs, and generic placeholders (`"Morrow User"`) gracefully without extra network calls.
8. **Direct Sign-In Navigation (`app/(onboarding)/welcome.tsx`, `app/(onboarding)/preferences.tsx`, `app/(auth)/auth.tsx`):**
   - `"I already have an account"` (and auth callback `"Back to Sign In"`) now open **Welcome back** (`Sign In`) directly by default without competing Create Account tabs, pairing with explicit footer links (`"Don’t have an account? Sign up"` / `"Already have an account? Sign in"`), while `"Get Started"` onboarding still routes directly to **Create Account**.
