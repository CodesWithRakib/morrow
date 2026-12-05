# 03 — Complete 24-Screen Specifications: Morrow

Every screen adheres to: safe-area insets, edge-to-edge Android layout, `360dp`–`432dp` responsiveness, keyboard-aware scrolling, Light & Dark semantic tokens, accessibility labels, and real SQLite/domain persistence.

---

## GROUP A — ONBOARDING & TODAY

### Screen 01 — Welcome (`app/(onboarding)/welcome.tsx`)
- **Purpose:** Introduce Morrow calmly and route to onboarding or sign-in.
- **Layout:** Warm `canvas` background + subtle non-blocking botanical SVG backdrop (`pointerEvents="none"`). Top-left `BrandMark` + `"Morrow"`. Hero SVG (`welcome`). Display heading `"Your work, remembered."`, bodyLarge subcopy explaining fast work capture, honest time tracking, and real reports. Bottom sticky CTA stack: `PrimaryButton` (`"Get Started"`) + `SecondaryButton` / text link (`"I already have an account"`).
- **States:** Instant render; checks onboarding/auth state at root router before mounting.
- **Navigation:** `Get Started` → Screen 02 (`work-preferences`); `I already have an account` → Screen 03 (`login`).

### Screen 02 — Work Preferences (`app/(onboarding)/preferences.tsx`)
- **Purpose:** Optional personalization stored in onboarding draft and synced to `profiles`.
- **Layout:** `ScreenHeader` with Back + `"Skip"` action. Editorial H1 `"How do you work?"`. Subtle `onboarding` botanical SVG.
  - Work type pill selector: `Developer` | `Freelancer` | `Both` | `Other`.
  - Working style pill selector: `Deep Focus` | `Client Retainers` | `Mixed Schedule` | `Flexible`.
  - Optional daily target chips: `No target` | `4h` | `6h` | `8h`.
  - Optional reminder toggle: `"Remind me to log work daily"` (toggle only; OS permission requested later or on enable).
  - Bottom `PrimaryButton` (`"Continue"`).
- **Business Rules:** Skipping sets defaults and proceeds to Screen 03 (if unauthenticated) or Screen 04 (if authenticated).

### Screen 03 — Login / Signup (`app/(auth)/auth.tsx` + `forgot-password.tsx`)
- **Purpose:** Custom Morrow authentication backed by Supabase Auth + SecureStore session persistence.
- **Modes:** Segmented pill toggle (`Sign In` | `Create Account`) + dedicated `Forgot Password` view.
- **Sign Up Fields:** Full Name (min 2 chars), Email, Password (min 8 chars, inline strength/requirement checklist), Confirm Password, Terms acceptance checkbox/row. CTA: `"Create account"`.
- **Sign In Fields:** Email, Password with Show/Hide icon button (`48dp` target), `"Forgot password?"` link, CTA: `"Sign in"`.
- **Additional:** Divider + `"Continue with Google"` button (enabled when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is configured; if unconfigured in local dev, shows clear informative notice instead of failing silently) + `"Continue Offline (Local Workspace)"` option only if explicitly needed? No—let's check auth rules: Supabase Auth is primary; if credentials aren't configured in `.env`, show clear configuration guidance + support local dev demo/offline-authenticated mode cleanly documented, while production auth requires real Supabase Auth!
- **States:** Inline Zod field errors, loading spinner on button, server error banner (`ErrorState` inline), verification-pending prompt if email confirmation is enabled on Supabase.

### Screen 04 — First Project Setup (`app/(onboarding)/first-project.tsx`)
- **Purpose:** Let new users optionally create their first project before entering Today.
- **Layout:** `ScreenHeader` with `"Skip for now"`. Editorial H1 `"Start with a project"`. `projects` SVG artwork.
  - Project Name (`TextField`, required if creating, 1–80 chars).
  - Description (`TextArea`, optional).
  - Project Type chips (`Client` | `Product` | `Internal` | `Learning`).
  - Curated 8-swatch Color Picker (`48dp` touch targets with checkmark + color name accessibility label).
  - CTA: `"Create Project"`.
- **Business Rules:** Marks `onboarding_completed = true`, saves project locally + queues outbox, navigates to `/(tabs)/today`.

### Screen 05 — Today Dashboard (`app/(tabs)/today.tsx`)
- **Purpose:** Daily anchor showing real tracked work without clutter.
- **Layout:**
  - Header: Dynamic greeting (`"Good morning."` / `"Good afternoon."` / `"Good evening."`), subcaption `"Your work, one moment at a time."`, formatted local date (`Saturday, Dec 5`), `SyncIndicator` pill, and circular Profile avatar/icon button (`48dp`, → Screen 22).
  - Summary Strip (`surface` container): Today's non-overlapping tracked duration (`DurationText`, `h2` tabular), activity count, and optional daily target progress bar (only rendered if `daily_target_minutes > 0`).
  - Active Timer Card (rendered only when an active or paused session exists): Title, project dot, live `TimerDisplay`, quick `Pause`/`Resume` + tap to open Screen 06.
  - Abandoned Timer Warning Banner (if running session > 12h): prompts recovery action.
  - Daily Reflection Shortcut Row: `"Daily Reflection"` showing preview snippet or `"Capture how today went"` → Screen 07.
  - Today's Recorded Work (`SectionHeading` + grouped `ActivityRow` items): title, project pill, recorded time, duration. Empty state (`empty-journal` SVG + `"Capture your first moment"` CTA).
  - Floating Dock anchored at bottom with safe padding.
- **Interactions:** Pull-to-refresh runs sync + query reload; tapping activity → Screen 10; tapping central Capture CTA → Screen 12.

### Screen 06 — Active Timer Detail (`app/timer/[id].tsx` or `app/timer/index.tsx`)
- **Purpose:** Focused view of the currently running or paused timer.
- **Layout:** Clean minimal header with Back + Status pill (`Running` in olive / `Paused` in info-slate). Project pill (tappable or editable). Large Activity Title (`h2`). Centered `TimerDisplay` (`display` 36sp+ tabular `HH:MM:SS`). Started timestamp (`Started at 09:42 AM`) + paused summary if paused.
- **Action Bar:**
  - Primary circular/pill toggle: `Pause` (when running) / `Resume` (when paused).
  - `PrimaryButton`: `Stop & Save` (commits `ended_at`, final `duration_seconds`, marks session `completed`, updates Today/Journal).
  - Subtle `Discard` text button → `ConfirmDialog` (`"Discard this time session? Recorded time will not be saved."`).
- **Business Rules:** Duration recalculated on foreground focus & 1Hz display tick from `(now - started_at - accumulated_paused_ms)`. Never trusts `setInterval` accumulator.

### Screen 07 — Daily Reflection (`app/reflection/[date].tsx` default today)
- **Purpose:** Calm, offline-first evening/daily reflection editor.
- **Layout:** `ScreenHeader` with date selector/display (`Today · Dec 5`) and live autosave indicator (`Saved` / `Saving...` / `Saved offline`).
- **Prompts:**
  1. `"What went well today?"` (`TextArea`, multiline)
  2. `"What needs attention tomorrow?"` (`TextArea`, multiline)
  3. `"General notes"` (`TextArea`, optional)
- **Behavior:** Debounced autosave (`500ms`) + immediate flush on blur/unmount to SQLite `daily_notes` and `sync_outbox`. Draft persists across navigation.

### Screen 08 — Journal Timeline (`app/(tabs)/journal.tsx`)
- **Purpose:** Chronological searchable work history.
- **Layout:**
  - Editorial Header `"Journal"` + Calendar icon button (→ Screen 09) + Search icon button (→ Screen 21).
  - Inline quick search bar + horizontal `FilterChip` bar (`All Projects` + project chips, `Date Range`, `Sort: Newest / Oldest`).
  - `SectionList` / `FlashList` grouped by `activity_date` (`DateHeader` showing date + daily subtotal).
  - `ActivityRow` entries separated by hairline dividers.
  - Footer pagination (`Load earlier entries` / incremental page size 30).
- **States:** Loading skeleton, `empty-journal` or `empty-search` SVG empty state, pull-to-refresh.

---

## GROUP B — JOURNAL AND CAPTURE

### Screen 09 — Calendar View (`app/journal/calendar.tsx`)
- **Purpose:** Inspect work history visually by month and day.
- **Layout:** `ScreenHeader` (`"Calendar"`). Month navigator (`< December 2026 >`) handling month/year rollovers cleanly. 7-column localized weekday grid (`Sun`–`Sat` or user week start). Each day cell (`>= 48dp` height) displays day number + subtle olive dot/bar if activities or reflection exist. Selected day highlighted with `primaryOlive` pill. Below grid: Selected date header + activity list + reflection indicator + `"Log for this date"` shortcut.
- **Business Rules:** Empty days remain tappable and show calm empty state. Dates bound strictly to user local `YYYY-MM-DD`.

### Screen 10 — Activity Detail (`app/activity/[id].tsx`)
- **Purpose:** Complete audit view of a single work activity.
- **Layout:** `ScreenHeader` with Back, Edit icon (→ Screen 11), Share/Copy menu.
  - Status badge (`Completed` / `In Progress` / `Note`), Project pill (or `"No project"`), Activity Title (`h1`), Date, Time range (if sessioned), Total Duration (`DurationText`), Description body.
  - **Time Sessions section:** Chronological list of linked `TimeSession` rows (`Start – End`, `Duration`, `Timer` vs `Manual` badge, plus `"Add manual time"` / `"Start timer for this activity"`).
  - Bottom destructive row: `"Delete activity"` → `ConfirmDialog` → soft delete (`deleted_at`) + Toast with `"Undo"` (`5s`).

### Screen 11 — Edit Activity (`app/activity/edit/[id].tsx`)
- **Purpose:** Safely modify an existing activity without silent overwrites.
- **Fields:** Title (required), Project selector sheet, Status (`Completed` / `In Progress`), Activity Date picker, Description (`TextArea`), Duration / optional Start & End time adjustment (for primary manual duration or adding/adjusting session).
- **Guards:** Tracks `isDirty`; Android back / header back triggers `ConfirmDialog` (`"Discard unsaved changes?"`). Checks `updated_at` / `version` before saving if conflict flagged.

### Screen 12 — Capture Bottom Sheet (`src/features/capture/CaptureSheet.tsx`)
- **Purpose:** Sub-5-second capture accessible from the FloatingDock anywhere.
- **Layout:** Rounded top sheet (`28px`), drag handle, title `"Capture a moment."`, segmented mode pill (`Quick Note` | `Start Timer` | `Manual Log`).
- **Modes:**
  1. **Quick Note:** Auto-focused single/multi-line `TextField` (`"What did you work on?"`), optional horizontal project chips, optional status toggle (`Completed` default / `In Progress`), `PrimaryButton` (`"Save moment"`).
  2. **Start Timer:** Auto-focused title input, optional project chips, `PrimaryButton` (`"Start timer"`). If a timer is already active, displays inline alert card with `"View Active Timer"` & `"Stop current & start new"`.
  3. **Manual Log:** Quick summary or immediate transition button (`"Open detailed time entry"`) → Screen 13 (pre-filling any typed title/project!).
- **Draft Preservation:** Unsaved title/project/mode persisted in lightweight Zustand capture draft so accidental swipe-down doesn't lose text.

### Screen 13 — Manual Time Entry (`app/activity/manual.tsx`)
- **Purpose:** Accurate historical or post-hoc time logging.
- **Fields:** Activity Title (required), Project picker (optional), Date picker (`YYYY-MM-DD`, defaults today), Input mode toggle (`Duration` e.g. `1h 30m` | `Start & End Time`), Description (`TextArea`), Status (`Completed` | `In Progress`).
- **Validation & Conflict Detection:**
  - Enforces positive duration (`> 0` and `<= 24h` per session) and `end > start` when time range provided.
  - Queries local `time_sessions` for that date and warns visibly (`warning` banner) if time range overlaps existing sessions (e.g., `"Overlaps with 'API Review' (10:00–10:45)"`). User can adjust times or check `"Log anyway (intentional overlap)"`.
  - Saves locally first (`Activity` + `TimeSession` with `source = 'manual'`) and queues outbox.

### Screen 14 — Project Library (`app/(tabs)/projects.tsx`)
- **Purpose:** Organize and review projects without overwhelming card grids.
- **Layout:** Editorial header `"Projects"` + `"New Project"` pill/icon CTA (→ Screen 16). Search input + segmented filter (`Active` | `Archived`). Editorial `ProjectRow` list separated by subtle dividers: color dot, project name, short description, last activity relative date, activity count, and total tracked duration.
- **Actions:** Tap row → Screen 15; swipe/overflow menu → Edit / Archive / Unarchive.

### Screen 15 — Project Detail (`app/project/[id].tsx`)
- **Purpose:** Inspect one project's full contribution and history.
- **Layout:** `ScreenHeader` with Back + Edit (→ Screen 16) + Archive/Restore action. Project color badge, Status badge (`Active` / `Archived`), Title (`h1`), Description. Stat row (`Total Tracked`, `Activities`, `Last Active`). Shortcut pill `"View Project Report"` (→ Screen 17 filtered to project). Recent activities list (tappable → Screen 10) + `"View all in Journal"` link.
- **Business Rules:** Archived banner clearly shown; historical activities remain fully readable.

### Screen 16 — Create / Edit Project (`app/project/form.tsx`)
- **Purpose:** Create or update a project safely.
- **Fields:** Name (required, unique-case-insensitive advisory or validated 1–80 chars), Description (`TextArea`), Color (8 curated swatches), Status (`Active` | `Archived` when editing).
- **Business Rules:** Projects with historical activities show `"Archive Project"` instead of hard delete, guaranteeing zero orphaned history.

---

## GROUP C — REPORTS, SEARCH, AND SETTINGS

### Screen 17 — Reports Overview (`app/(tabs)/reports.tsx`)
- **Purpose:** Honest, data-grounded overview of work patterns.
- **Layout:**
  - Header `"Reports"` + Period selector pills (`This Week` | `Last Week` | `Last 30 Days` | `Custom`). Optional Project filter chip.
  - KPI Summary (`StatDisplay`): Total Tracked Time, Activity Count, Active Days, Period Comparison vs. previous equivalent period (shows `"—"` / `"No prior data"` if previous period has 0 records—never fabricated).
  - Daily Distribution bar chart (accessible custom SVG/View bars with exact day labels & tabular durations).
  - Project Breakdown list (horizontal proportional bars + exact durations).
  - Quick Actions: `"Open Daily Report"` (→ Screen 18), `"Open Weekly Report"` (→ Screen 19), `"Generate & Edit Report"` (→ Screen 20).
- **Empty State:** `empty-reports` SVG when period has zero records.

### Screen 18 — Daily Report (`app/reports/daily.tsx`)
- **Purpose:** Structured daily summary ready for standup or client update.
- **Layout:** Date navigator (`< Today, Dec 5 >`), Total Tracked Duration (tabular, non-overlapping; distinguishes timer vs. manual breakdown if both exist), Project Time Distribution, **Completed Work** list, **In-Progress / Pending** list, **Daily Reflection** snippet (or `"No reflection recorded"`), and primary CTA `"Edit & Share Report"` (→ Screen 20).

### Screen 19 — Weekly Report (`app/reports/weekly.tsx`)
- **Purpose:** Structured weekly summary honoring the user's local week convention (Monday start default, configurable).
- **Layout:** Week range navigator (`< Nov 30 – Dec 6, 2026 >`), Total Tracked Time, Active Days (`X / 7`), Activity Count, Equivalent-period delta, Daily Duration Bar Chart, Project Distribution, Work Highlights (derived strictly from recorded activities), Reflection Summary across the week, and CTA `"Edit & Share Report"` (→ Screen 20).

### Screen 20 — Report Editor (`app/reports/editor.tsx`)
- **Purpose:** Customize deterministic reports for clients/managers without losing source truth.
- **Layout:** `ScreenHeader` (`"Report Editor"`) + `"Reset to Generated"` action when edited. Report Title (`TextField`), Date Range subtitle, Structured Preview / Editable Markdown-plain sections (`TextArea`), bottom action bar: `Copy` (clipboard + Toast), `Share` (native Android share sheet via `Share` / `expo-sharing`), `Save Report` (persists to `saved_reports` with both `generated_content` and `edited_content`).

### Screen 21 — Global Search (`app/search/index.tsx`)
- **Purpose:** Instant cross-entity search over user-owned local data.
- **Layout:** Auto-focused Search input with clear button (`X`). Recent Searches chips (persisted locally, tap to fill, clear all). Scope FilterChips (`All` | `Activities` | `Projects` | `Notes` | `Reports`), Project filter, Date range filter.
- **Results:** Grouped sections with matched substring highlighting (`primaryOlive` tint). Empty state (`empty-search` SVG).

### Screen 22 — Profile & Settings (`app/(tabs)/../settings/index.tsx` → `app/settings/index.tsx`)
- **Purpose:** Account overview, preferences, privacy, and data ownership.
- **Sections:**
  - **Account:** Avatar initial, Display Name (editable modal/inline), Email, Work Type & Daily Target editor, Sync status & `"Sync now"` action.
  - **Preferences:** `Appearance` (→ Screen 23), `Notifications` (→ Screen 24).
  - **Data & Privacy:** `Export Data (JSON)` (generates complete user JSON dump and opens `expo-sharing`), `Sync Conflicts` (if any), `Delete Account` (explicit multi-step confirmation requiring password/phrase `"DELETE"`, clears local SQLite + triggers Supabase account deletion workflow).
  - **About Morrow:** Version, build info, privacy summary, `"Sign Out"`.

### Screen 23 — Appearance (`app/settings/appearance.tsx`)
- **Purpose:** Live theme control.
- **Layout:** `ScreenHeader` (`"Appearance"`). Live interactive mini-preview card showing Today row + Capture pill in the selected theme. Radio options (`48dp+` rows): `System default`, `Light`, `Dark`. Selecting updates Zustand + SQLite/Profile immediately with zero flicker.

### Screen 24 — Notification Preferences (`app/settings/notifications.tsx`)
- **Purpose:** Respectful reminder configuration.
- **Layout:** Permission Status banner (when denied: calm explanation + `"Open System Settings"` button using `Linking.openSettings()`—never repeats OS prompt after denial).
  - Toggle: `Daily work reminder` + Time picker (default `09:30` or `18:00`).
  - Toggle: `Pending work / reflection reminder` + Time picker (default `19:30`).
  - Toggle: `Quiet hours` + Start time (`22:00`) & End time (`08:00`).
- **Business Rules:** Permission requested contextually only when user toggles on a reminder from `undetermined` state. Cancels existing scheduled IDs before rescheduling to eliminate duplicates, and skips scheduling inside quiet hours.
