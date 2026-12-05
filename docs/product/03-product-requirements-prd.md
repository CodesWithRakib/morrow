# 03 — Product Requirements Document (PRD): Morrow

## 1. Overview

This PRD translates the Morrow Business Requirements into concrete features, user stories, acceptance criteria, priorities, and failure-handling expectations across all 24 screens.

**Priority Scale:**
- **P0 (MVP Critical):** Required for core product value and Phase 1–9 release.
- **P1 (MVP Complete):** Essential polish, notifications, search breadth, export/delete workflows.
- **P2 (Post-MVP):** Deferred to Section 15 Future Roadmap.

---

## 2. Feature Matrix & Priorities

| Epic | Feature | Priority | Screens |
|---|---|---|---|
| **E1: Onboarding & Auth** | Welcome, Work Preferences, Custom Login/Signup/Reset, First Project Setup | P0 | S01–S04 |
| **E2: Today Dashboard** | Daily overview, non-overlapping total, target progress, active timer widget, quick reflection link | P0 | S05 |
| **E3: Rapid Capture** | Central Capture Bottom Sheet (Quick Note, Start Timer, Manual Log) with draft persistence | P0 | S12, S13 |
| **E4: Reliable Timer** | Timestamp-based timer detail, pause/resume/stop/discard, restart recovery, abandoned-session warning | P0 | S06 |
| **E5: Activities & Journal** | Activity detail/edit/delete, grouped Journal Timeline, Monthly Calendar, Daily Reflection | P0 | S07–S11 |
| **E6: Projects** | Project Library (Active/Archived), Project Detail, Create/Edit/Archive Project | P0 | S14–S16 |
| **E7: Reports** | Reports Overview, Daily Report, Weekly Report, Editable Report Editor + Copy/Share/Save | P0 | S17–S20 |
| **E8: Global Search** | Unified search across activities, projects, notes, reports + recent searches & filters | P1 | S21 |
| **E9: Offline Sync** | Local SQLite source-of-truth, durable outbox, exponential backoff, conflict preservation, status indicator | P0 | Cross-cutting |
| **E10: Settings & Notifications** | Profile & Settings, System/Light/Dark Appearance, Notification Preferences, Export, Account Deletion | P1 | S22–S24 |

---

## 3. Detailed User Stories & Acceptance Criteria

### Epic 1: Onboarding & Custom Authentication (Screens 01–04)
- **US-01 (Welcome):** As a first-time user, I want a calm introduction to Morrow with clear Get Started and Sign In paths so I understand what the app does immediately.
  - *AC:* Brand mark, tagline "Your work, remembered.", custom SVG hero illustration, `Get Started` pill CTA, `I already have an account` secondary link.
- **US-02 (Work Preferences):** As a new user, I want to optionally pick my work type, working style, daily target, and reminder preference—or skip—without blocking setup.
  - *AC:* Selecting options updates onboarding draft; tapping `Skip` proceeds cleanly; preferences persist to Profile upon auth completion.
- **US-03 (Custom Auth):** As a user, I want to register, sign in, toggle password visibility, recover my password, and see clear inline validation and server errors without leaving Morrow's design language.
  - *AC:* Zod validates name/email/password/terms inline; Supabase Auth session persists via SecureStore; Google Sign-In button gracefully handles unconfigured OAuth env; service-role key never present.
- **US-04 (First Project):** As a newly onboarded user, I want to optionally create my first project (name, description, type, color) or skip to Today.
  - *AC:* Validated project saves locally & queues sync; `Skip for now` marks onboarding complete and opens Today.

### Epic 2: Today Dashboard & Daily Reflection (Screens 05, 07)
- **US-05 (Today Overview):** As a user, I want to see a time-of-day greeting, today's date, total tracked duration, optional daily target bar, any running timer, and today's activities.
  - *AC:* Tracked total merges overlapping intervals so overlapping sessions are never double-counted. Empty state shows original illustration and quick-capture prompt. Pull-to-refresh triggers sync/refresh.
- **US-06 (Daily Reflection):** As a user, I want to jot down what went well, what needs attention tomorrow, and general notes with automatic saving and offline support.
  - *AC:* Debounced autosave writes to local SQLite `daily_notes` and queues outbox; displays `Saving...` / `Saved` status; navigating away preserves draft.

### Epic 3: Capture & Manual Logging (Screens 12, 13)
- **US-07 (Quick Note):** As a busy developer, I want to open Capture, type a short title/note, optionally pick a project, and save in under 5 seconds.
  - *AC:* Activity created with `status = 'completed'` (or `'in_progress'` if chosen, defaulting to logged activity without forcing a timer), `activity_date = local today`, draft preserved if sheet closed accidentally before save.
- **US-08 (Start Timer from Capture):** As a user, I want to start timing an activity directly from the Capture sheet.
  - *AC:* Creates/links activity and starts a `TimeSession` if no other timer is active. If a timer is already running, prompts user to open/stop the active timer rather than silently creating duplicates.
- **US-09 (Manual Time Entry):** As a user, I want to log past or today's work with date, duration or start/end time, optional project, and description, with overlap warnings.
  - *AC:* Validates positive duration and `end > start`; checks existing sessions on that date for time overlaps; clearly warns user of conflict while allowing intentional historical logging with confirmation.

### Epic 4: Timestamp-Based Timer Engine (Screen 06)
- **US-10 (Reliable Timer):** As a user, I want my active timer to stay accurate even if I close the app, lock my phone, or reboot.
  - *AC:* Elapsed seconds computed purely from persisted `started_at`, `paused_at`, and `accumulated_paused_seconds` (or segment intervals). Pausing freezes elapsed duration; resuming records pause duration accurately; stopping persists final `duration_seconds`; discarding requires confirmation.
- **US-11 (Interrupted / Abandoned Session Recovery):** As a user, if I forgot a timer running overnight (e.g., > 12 hours), I want Morrow to warn me and let me adjust or stop cleanly.
  - *AC:* On resume/open, sessions exceeding configurable threshold (default 12h) show a non-destructive recovery banner allowing `Stop at current time`, `Edit end time`, or `Keep running`.

### Epic 5: Journal, Calendar & Activity Management (Screens 08–11)
- **US-12 (Journal Timeline):** As a user, I want to browse my recorded work grouped by date, filter by project/date, sort newest/oldest, and search.
  - *AC:* Uses date-grouped section headers instead of repetitive cards; supports pagination (`Load more` / infinite scroll); tapping a row opens Activity Detail.
- **US-13 (Calendar View):** As a user, I want a month calendar with subtle activity indicators so I can inspect any past or empty day.
  - *AC:* Month navigation handles Dec↔Jan transitions cleanly; dates reflect local timezone `activity_date`; empty dates remain selectable with calm empty state.
- **US-14 (Activity Detail & Edit):** As a user, I want to inspect an activity's metadata and time sessions, copy details, share, edit, or safely delete it.
  - *AC:* Delete prompts confirmation and executes soft-delete (`deleted_at`) + undo toast option. Edit warns on unsaved changes (`beforeRemove` guard) and preserves conflict safety if server version changed.

### Epic 6: Projects (Screens 14–16)
- **US-15 (Project Library & Detail):** As a user, I want to see active and archived projects with total tracked time, activity count, last activity date, and drill into a project's history and project report.
  - *AC:* Archiving a project moves it to Archived tab/filter without deleting or hiding historical activity records. Projects with activity history cannot be hard-deleted (archive enforced).

### Epic 7: Deterministic Reports (Screens 17–20)
- **US-16 (Reports Overview, Daily & Weekly):** As a user, I want accurate summaries of my daily and weekly work showing total time, active days, project breakdown, completed vs. in-progress items, and reflections.
  - *AC:* All totals use non-overlapping merged session intervals + manual un-sessioned durations where applicable without double counting. Equivalent-period comparison shows real delta or "No prior period data" instead of fake percentages.
- **US-17 (Report Editor):** As a user, I want to edit the generated report text, copy it to clipboard, share via Android share sheet, and save a snapshot without losing the original deterministic baseline.
  - *AC:* Stores `generated_content` separately from `edited_content` so users can always inspect or reset to the original generated report.

### Epic 8: Global Search (Screen 21)
- **US-18 (Global Search):** As a user, I want to search across activities, projects, daily notes, and saved reports with recent searches and filters.
  - *AC:* Queries local SQLite across user-owned non-deleted records, highlights matched substrings, stores recent search terms locally, and provides one-tap clear.

### Epic 9: Settings, Appearance, Notifications & Privacy (Screens 22–24)
- **US-19 (Appearance):** As a user, I want to switch between System, Light, and Dark modes with instant live preview and persistence.
  - *AC:* Semantic theme tokens update immediately across all screens and persist in local store + Profile.
- **US-20 (Notification Preferences):** As a user, I want optional daily tracking and pending-work reminders respecting quiet hours and Android permission etiquette.
  - *AC:* Permission requested only when user enables a reminder; if denied, displays clear instructions to open Android system settings without nagging repeatedly. Schedules deterministic local notifications and cancels cleanly when disabled or in quiet hours.
- **US-21 (Data Export & Account Deletion):** As a user, I want to export all my data and delete my account transparently.
  - *AC:* Export compiles user-owned SQLite/server data into a structured JSON file shared via `expo-sharing` / `expo-file-system`. Account deletion requires explicit confirmation, purges cloud data via Supabase RPC/Edge function (or clear documented server workflow + local wipe), and signs out cleanly.

---

## 4. Failure Scenarios & Mitigations

| Failure Scenario | Expected System Behavior |
|---|---|
| Network drops during Capture / Edit / Reflection | Save succeeds immediately in SQLite; mutation queued in `sync_outbox`; `SyncIndicator` shows Offline / Pending count. |
| App killed while timer is running | Persisted `time_sessions` row with `status = 'running'` and `started_at` recovered on launch; elapsed time remains exact. |
| User taps Start Timer twice rapidly | Guarded by atomic SQLite check/transaction enforcing max 1 active timer per user; second request focuses existing timer or warns. |
| Device clock adjusted backward while timer running | Engine detects negative delta (`now < last_known_at`), clamps display safely to >= accumulated duration, and flags clock anomaly on session. |
| Supabase unavailable or credentials missing in dev | App operates fully in local-first mode; sync pauses gracefully with clear non-blocking status rather than crashing. |
| Conflicting edit between two devices | Sync detects `updated_at` / `version` mismatch; preserves both server and local copy in `sync_conflicts` for explicit user resolution. |
