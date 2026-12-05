# Physical Android Device QA Execution Guide — Morrow

**App:** Morrow (*"Your work, remembered."*)
**Target OS:** Android (API 26+ recommended; tested across compact `360dp`, standard `393dp`, and large `432dp` screen widths)
**Build Profiles (`app.config.ts` / `eas.json`):**
- Development: `com.morrow.app.dev` (scheme `morrow-dev`, `eas build --platform android --profile development`)
- Staging / Preview: `com.morrow.app.staging` (scheme `morrow-staging`, `eas build --platform android --profile staging`)
- Production: `com.morrow.app` (scheme `morrow`, `eas build --platform android --profile production`)

> **Important Honesty Note:** No physical Android device or emulator tests have been executed yet on the build workstation. All test cases below start as **`[ ] Pending`** and must be executed and recorded on real Android hardware before MVP release.

---

## 1. Expo Go vs. EAS Development Build Compatibility Matrix

Because Morrow uses native Android modules (`expo-sqlite`, `expo-secure-store`, `expo-notifications`, `expo-sharing`, `expo-file-system`, custom URI schemes), know what can run in **Expo Go** versus what **requires an EAS Development Build**:

| QA Area | Expo Go | EAS Development Build (`com.morrow.app.dev`) | Notes |
|---|---|---|---|
| **Welcome, Onboarding, Custom Auth (Email/Password)** | Supported | **Recommended** | Works in Expo Go on same LAN; dev build avoids Metro LAN instability |
| **SQLite Persistence & Offline Capture** | Supported | Supported | Uses local sandbox `morrow.db` |
| **Two-Account Isolation & Supabase RLS Sync** | Supported | Supported | Verify against live Supabase project |
| **Timer Background & Force-Stop Recovery** | Partial | **Required** | Force-stopping Expo Go kills the shared host container; real app process kill & restart must be verified on a standalone/dev build |
| **Android Hardware Back, Keyboard & Layouts** | Supported | **Required for Edge-to-Edge** | Dev build validates exact AndroidManifest `windowSoftInputMode`, status bar, and navigation bar insets |
| **Local Notifications & Permission Denial Flow (`POST_NOTIFICATIONS`)** | Limited (Expo Go shares host permissions) | **Required** | Android 13+ runtime permission prompt, denial state, and `Open system settings` deep-link must be tested on `com.morrow.app.dev` |
| **Custom Scheme Deep Links (`morrow-dev://auth/reset`, `auth/callback`)** | Not supported (`exp://...` only) | **Required** | Custom URI schemes only register in `AndroidManifest.xml` in a dev/preview/production build |
| **JSON Export (`expo-sharing`) & Account Deletion** | Supported | **Recommended** | Verify Android Sharesheet MIME type & target apps on real build |

---

## 2. Pre-Test Environment Setup

1. **Supabase Dashboard (Development Project):**
   - **Authentication → Providers → Email:** `Enable Email Signup = ON`, **`Confirm email = OFF`** (required for frictionless dev signup).
   - **Migrations Applied:** `0001_initial_schema.sql` and `0002_rls_and_functions.sql` applied cleanly.
   - **Test Accounts:** Prepare two fresh test emails (e.g., `qa.userA@example.com` and `qa.userB@example.com`), plus optionally one legacy unverified account if testing `AUTH_EMAIL_NOT_VERIFIED`.
2. **App Configuration (`.env.local` / EAS Build):**
   - `EXPO_PUBLIC_APP_ENV=development`
   - `EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION=optional`
   - `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` set (never `SUPABASE_SERVICE_ROLE_KEY`).
3. **Evidence Tools Ready:**
   - Android screen recorder + Screenshot shortcut
   - `adb logcat` connected (`adb logcat -s ReactNativeJS Expo`) for crash/console inspection (remember: never share raw tokens or passwords in bug reports).

---

## 3. Master QA Test Cases

### A. Authentication, Session Persistence & Two-Account Isolation

#### `QA-AUTH-01` — Immediate Signup & Onboarding (Development Mode)
- **Preconditions:** Fresh app install (or signed out), network connected, Supabase `Confirm email = OFF`.
- **Steps:**
  1. Launch app → confirm **Welcome** (`"Your work, remembered."`).
  2. Tap **Get Started** → select `Developer`, `Deep focus`, `6h / day` → tap **Continue**.
  3. On **Create your ledger**, enter Full name, unused Email (`qa.userA@...`), valid Password (`Password123`), Confirm Password, check terms → tap **Create account**.
  4. On **Start with a project**, enter `"Client Portal"`, pick `Olive`, tap **Create Project**.
- **Expected Result:** Account creates immediately with toast `"Account created. Welcome to Morrow."`, transitions directly to **First Project** without blocking on email verification, and lands on **Today** showing `"Client Portal"` available. User row appears in Supabase `auth.users` and `public.profiles` (`onboarding_completed = true`).
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screen recording from Create Account tap to Today load; screenshot of Supabase `profiles` row; `logcat` errors if any.

#### `QA-AUTH-02` — Invalid Credentials & Duplicate Account
- **Preconditions:** `qa.userA` exists in Supabase; user is signed out on **Sign In / Create Account**.
- **Steps:**
  1. Switch to **Create Account** and attempt signup with `qa.userA`'s email.
  2. Switch to **Sign In**, enter `qa.userA` and an incorrect password (`WrongPass99`), tap **Sign in**.
  3. Clear password, enter empty/malformed email, tap **Sign in**.
- **Expected Result:**
  1. Duplicate signup shows inline error (`"An account with this email already exists..."`) without creating a session.
  2. Wrong password shows `"Email or password is incorrect."`.
  3. Malformed inputs trigger inline Zod messages without network calls.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of each inline error state; verify no stack trace or raw token appears.

#### `QA-AUTH-03` — Session Persistence Across App Restart & Logout
- **Preconditions:** Signed in as `qa.userA` on **Today**.
- **Steps:**
  1. Swipe Morrow away from Android Recents (process kill).
  2. Re-launch Morrow from launcher icon.
  3. Open **Profile & Settings** (profile icon top-right on Today) → tap **Sign out**.
  4. Force-close and reopen Morrow.
- **Expected Result:**
  - Step 2 opens directly onto **Today** as `qa.userA` (restored from `SecureStore`, skipping Welcome/Onboarding).
  - Step 3 routes to **Welcome**.
  - Step 4 stays on **Welcome** (session not resurrected).
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screen recording of kill → relaunch and sign out → relaunch.

#### `QA-AUTH-04` — Two-Account Isolation (On-Device & Supabase RLS)
- **Preconditions:** Signed in as `qa.userA` with Project `"Alpha Secret"`, Activity `"User A Task"`, Recent Search `"Alpha"`, and Capture Draft text typed but unsaved.
- **Steps:**
  1. Open **Profile & Settings** → tap **Sign out**.
  2. Sign up / sign in as `qa.userB` (`qa.userB@...`).
  3. Inspect **Today**, **Journal**, **Projects**, **Reports**, **Search** (Recent Searches), and open the **Capture Sheet** (`+`).
  4. Check **Settings → Sync now**.
- **Expected Result:**
  - `qa.userB` sees **zero** projects, activities, reports, or recent searches belonging to `qa.userA`.
  - Capture Sheet draft is completely empty (no leaked `qa.userA` text or `projectId`).
  - Supabase pull only returns `qa.userB` rows (enforced by RLS `auth.uid() = user_id`).
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of `qa.userB`'s Projects, Journal, Search, and Capture Sheet.

#### `QA-AUTH-05` — Existing Unverified Account Handling (If Applicable)
- **Preconditions:** An unconfirmed user exists in `auth.users` from before `Confirm email` was turned OFF.
- **Steps:** Attempt **Sign In** with that account's email and password.
- **Expected Result:** Login is safely rejected with `AUTH_EMAIL_NOT_VERIFIED` guidance (`"This earlier account is still unverified in Supabase..."`) and offers **Resend verification email**—never bypasses verification.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshot of error card & resend button.

---

### B. Core Product Features (Projects, Capture, Activities, Journal, Calendar, Reports, Search, Settings)

#### `QA-CORE-01` — Project Create, Edit, Archive, Restore & Empty Delete
- **Preconditions:** Signed in on **Projects** tab.
- **Steps:**
  1. Tap **New** → create `"Temp Empty"` (Ochre color) → tap **Create project**.
  2. Open `"Temp Empty"` → tap **Delete empty project** → confirm **Delete**.
  3. Tap **New** → create `"Client Retainer"` (Clay color).
  4. Capture one Quick Note assigned to `"Client Retainer"`.
  5. Open `"Client Retainer"` → confirm **Delete empty project** is NOT shown → tap Edit icon, rename to `"Client Retainer Q4"` → save → tap Archive icon.
  6. Switch **Projects** filter to **Archived**, open `"Client Retainer Q4"`, verify activity & duration remain intact, then tap Restore icon.
- **Expected Result:** Empty project deletes cleanly; non-empty project can only be archived/restored and preserves all linked historical activities and totals.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of Archived tab and Project Detail activity list.

#### `QA-CORE-02` — Quick Note Capture & Manual Time Entry (Overlap Detection)
- **Preconditions:** Signed in on **Today**.
- **Steps:**
  1. Tap central dark charcoal `+` button → type `"Reviewed API schema"`, select `"Client Retainer Q4"`, tap **Save moment**.
  2. Tap `+` → switch to **Manual Log** → tap **Open detailed time entry**.
  3. Enter `"Architecture sync"`, `Start & End time`, `10:00` to `11:00` → tap **Save work entry**.
  4. Open Manual Time Entry again for the same date with `10:30` to `11:30`.
  5. Observe conflict warning → tap **Tap to confirm intentional overlap** → save.
- **Expected Result:**
  - Quick Note appears on Today immediately.
  - Step 4 displays `"Overlaps 1 existing session"` warning and disables save until confirmed.
  - Today's total duration after Step 5 shows **`1h 30m`** (merged `10:00–11:30`), NOT `2h`, with note `"Overlapping sessions merged cleanly without double-counting."`
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshot of overlap warning card and Today summary card showing `1h 30m`.

#### `QA-CORE-03` — Activity Detail, Edit (Timer Preservation), Soft Delete & Undo
- **Preconditions:** One timed activity (`"Timed Work"`, e.g. `1m 30s`) and one manual activity exist.
- **Steps:**
  1. Open `"Timed Work"` → tap Edit icon → change **Title only** to `"Timed Work Renamed"` → tap **Save changes**.
  2. Reopen `"Timed Work Renamed"` and verify its **Time Sessions** row still displays exact `Start – End` timestamps and `"Timer session"`.
  3. Tap Edit icon again → change title without saving → press Android Back (or header Back).
  4. Confirm `"Discard unsaved changes?"` dialog appears → tap **Discard**.
  5. On **Activity Detail**, tap **Delete activity** → confirm **Delete** → immediately tap **Undo** on the toast.
- **Expected Result:** Title-only edit preserves original timer timestamps; unsaved edit triggers discard guard; delete + Undo restores activity and time session cleanly.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Before/after screenshots of Time Sessions list; screen recording of Undo toast restoration.

#### `QA-CORE-04` — Journal Timeline, Calendar View & Global Search
- **Preconditions:** Activities exist across at least 2 different dates and 2 projects.
- **Steps:**
  1. Open **Journal** tab → test project `FilterChip`, inline search filter, and sort toggle (Newest/Oldest).
  2. Tap Calendar icon → switch months `<` and `>` across year/month boundary → tap a date with entries and an empty date → tap **Log date** on empty date.
  3. Tap Search icon (or from Today header) → search a keyword → verify substring highlight → tap a result → reopen Search and verify **Recent Searches** chip appears → tap **Clear**.
- **Expected Result:** Timeline groups by local `YYYY-MM-DD`; empty calendar dates remain selectable; Search highlights matches and persists recent searches per user.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of grouped Journal, Calendar month grid, and highlighted Search results.

#### `QA-CORE-05` — Daily Reflection (Autosave) & Deterministic Reports + Editor
- **Preconditions:** Activities logged today.
- **Steps:**
  1. From **Today**, tap **Daily Reflection** → type answers into `"What went well today?"` and `"What needs attention tomorrow?"` → wait ~1s until `"Saved offline & ready"` appears → navigate back → reopen Reflection to confirm persistence.
  2. Open **Reports** tab → test `This week` / `Last week` / `Last 30 days` and project filters.
  3. Open **Daily Report** and **Weekly Report** → verify totals match Today/Journal with zero double counting and honest `"No prior data"` / empty states where applicable.
  4. Tap **Edit & Share Report** → edit report body → tap **Copy**, **Share**, and **Save Report**.
  5. Reopen saved report from Search → verify edited content saved and **Reset to generated baseline** icon restores original deterministic text.
- **Expected Result:** Reflection autosaves offline; Reports reflect real data only; Editor preserves baseline and opens Android share sheet cleanly.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of Daily/Weekly reports, Share sheet, and Report Editor reset action.

---

### C. Timer Engine Lifecycle (Background & Force-Stop Recovery)

#### `QA-TIMER-01` — Start, Pause, Resume, Background & Force-Stop Recovery *(Requires EAS Dev Build)*
- **Preconditions:** Running `com.morrow.app.dev` on physical Android; no active timer.
- **Steps:**
  1. Tap `+` → **Start Timer** → enter `"Android timer test"` → tap **Start timer**.
  2. Note exact wall-clock start time (e.g., `11:00:00`). Let run 2 minutes (`00:02:00`).
  3. Tap **Pause** → wait 2 minutes of real wall-clock time → confirm display stays frozen at `00:02:00`.
  4. Tap **Resume** → immediately press Android Home / lock screen for 3 minutes.
  5. Unlock phone, reopen Morrow, and immediately **Force Stop** app (Android App Info → Force Stop, or swipe away + `adb shell am force-stop com.morrow.app.dev`).
  6. Wait 1 minute, relaunch Morrow.
  7. Open **Active Timer** → tap **Stop & Save**.
- **Expected Result:**
  - Relaunch recovers `"Android timer test"` automatically on Today & Active Timer.
  - Final saved duration equals active running intervals only (`~6m`, excluding the 2m paused interval), with zero JS-timer drift.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Wall-clock timestamps vs. displayed `TimerDisplay` screenshots before/after lock and force-stop.

#### `QA-TIMER-02` — Duplicate Active Timer Prevention & Discard
- **Preconditions:** `"Active Task A"` timer is currently running or paused.
- **Steps:**
  1. Open `+` → switch to **Start Timer**.
  2. Observe inline warning banner (`"Timer already running: Active Task A"`) and disabled **Start timer** CTA.
  3. Tap **View active timer** → tap **Discard session** → confirm **Discard**.
- **Expected Result:** Second concurrent timer cannot be started; discard removes session cleanly with 0s added to Today.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshot of active-timer guard inside CaptureSheet.

---

### D. SQLite Persistence, Offline Capture & Reconnection Sync

#### `QA-SYNC-01` — Offline Work Capture, App Restart & Reconnect Drain
- **Preconditions:** Signed in as `qa.userA` online, initial sync complete (`Synced`).
- **Steps:**
  1. Enable **Airplane Mode** (Wi-Fi & Mobile Data OFF).
  2. Create Project `"Offline Fieldwork"`, capture 2 Quick Notes, log 1 Manual Entry (`30m`), and edit Daily Reflection.
  3. Verify `SyncIndicator` shows `Offline · N`.
  4. Force-close Morrow and reopen while **still in Airplane Mode**.
  5. Verify all offline records are visible in Today, Journal, Projects, and Daily Report.
  6. Disable Airplane Mode (reconnect internet) → pull-to-refresh on Today (or wait for NetInfo trigger).
  7. Inspect Supabase Dashboard tables (`projects`, `activities`, `time_sessions`, `daily_notes`) for `qa.userA`.
- **Expected Result:** Zero data loss across offline restart; upon reconnect, outbox drains in dependency order (`projects` → `activities` → `time_sessions` → `daily_notes`) without duplicates; `SyncIndicator` returns to `Synced`.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshot of `Offline · N` pill, post-restart Today screen, and Supabase table rows showing single clean UUID records.

#### `QA-SYNC-02` — Conflict Preservation (Non-Destructive Resolution)
- **Preconditions:** Activity `"Shared Note"` (`version = 1`) synced to Supabase.
- **Steps:**
  1. Turn ON Airplane Mode on device → edit `"Shared Note"` title to `"Edited Offline"` → save.
  2. In Supabase Dashboard Table Editor, manually update that same row's `title` to `"Edited on Server"` and bump `version = 2` (trigger updates `updated_at`).
  3. Reconnect device → trigger **Sync now**.
  4. Open **Profile & Settings** → inspect **Sync Conflicts (1)** → test **Keep mine** (or **Use server**).
- **Expected Result:** Offline edit is **not** silently overwritten; `SyncIndicator` flags `Sync conflict`; Settings surfaces both options and resolves cleanly without duplicate conflict rows.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshot of Sync Conflicts card in Settings and final resolved row in Supabase.

---

### E. Android Experience (Keyboard, Layouts, Back Button, Theme, Notifications, Export & Deletion)

#### `QA-UI-01` — Keyboard Behavior, Safe Areas & Appearance Switching
- **Preconditions:** Test on narrow (`360dp` if available) and standard/large (`393dp`–`432dp`) Android displays.
- **Steps:**
  1. Open **Settings → Appearance** → switch `Light` → `Dark` → `System default`; verify live preview & full app contrast.
  2. Open **CaptureSheet**, **Manual Time Entry**, **Edit Activity**, **Daily Reflection**, and **Report Editor**; tap lowest text inputs to raise the Android soft keyboard.
  3. Scroll and tap bottom submit buttons while keyboard is visible.
- **Expected Result:** No text overlaps, no clipped labels under system status/gesture bars, and bottom action buttons remain reachable with keyboard open.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of Dark mode Today + Reports + CaptureSheet with keyboard open.

#### `QA-NAV-01` — Android Hardware Back Button Matrix
- **Steps:**
  1. Open `CaptureSheet` on Today → press Android hardware Back.
  2. Navigate to `Journal` tab → press Android Back.
  3. Open `Edit Activity`, modify title → press Android Back.
  4. On `Today` tab with nothing open → press Android Back.
- **Expected Result:**
  1. Closes `CaptureSheet` without leaving Today.
  2. Returns from `Journal` to `Today`.
  3. Intercepts Back with `"Discard unsaved changes?"` dialog.
  4. Exits app cleanly to Android launcher.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Short screen recording of all 4 Back button interactions.

#### `QA-NOTIF-01` — Contextual Notification Permissions & Quiet Hours *(Requires EAS Dev Build)*
- **Preconditions:** Fresh install of `com.morrow.app.dev` on Android 13+.
- **Steps:**
  1. Open **Profile & Settings → Notifications** (verify OS prompt does NOT fire on screen open).
  2. Toggle **Daily work reminder** ON → tap **Don't allow** on Android OS prompt.
  3. Toggle **Daily work reminder** ON again.
  4. Tap **Open system settings** → enable Notifications for Morrow → return and toggle ON `18:00` reminder + toggle **Quiet hours** (`22:00 – 08:00`).
- **Expected Result:**
  - Step 2–3: After denial, Morrow never spams the OS permission dialog again; displays `"Notifications are turned off"` banner with **Open system settings** button.
  - Step 4: Schedules daily reminder cleanly without duplicate notifications; reminders falling inside quiet hours are skipped.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Screenshots of denied banner, Android App Notification settings, and enabled schedule state.

#### `QA-PRIV-01` — JSON Data Export & Full Account Deletion
- **Preconditions:** Signed in as disposable test user `qa.delete@example.com` with at least 1 project, 1 activity, and 1 reflection.
- **Steps:**
  1. Open **Profile & Settings → Export all data (JSON)**.
  2. Save/inspect the generated `morrow-export-YYYY-MM-DD.json` via Android Share sheet (e.g., save to Files / Drive).
  3. Tap **Delete account** → verify **Delete forever** button is disabled until `"DELETE"` is typed → type `DELETE` → tap **Delete forever**.
  4. Check Supabase Dashboard `auth.users` and `public.activities` / `public.projects` for `qa.delete`.
  5. Try signing back in as `qa.delete@example.com`.
- **Expected Result:**
  - Export JSON contains valid `schema_version: 1` with `profile`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, and `reminders`.
  - Deletion removes all local SQLite user rows, clears `SecureStore`, deletes the Supabase `auth.users` record (cascading all cloud tables via `delete_own_account()`), routes to **Welcome**, and subsequent login fails.
- **Pass/Fail:** `[ ] Pass  [ ] Fail`
- **Bug Evidence to Collect:** Exported JSON file snippet (redacted), screenshot of Welcome post-deletion, and Supabase `auth.users` confirmation.

---

## 4. QA Sign-Off Summary Sheet

| Test ID | Feature Area | Build Required | Status | Tester / Device | Notes |
|---|---|---|---|---|---|
| `QA-AUTH-01` | Dev Signup & Onboarding | Expo Go / Dev Build | `[ ]` | | |
| `QA-AUTH-02` | Invalid Creds & Duplicate | Expo Go / Dev Build | `[ ]` | | |
| `QA-AUTH-03` | Persistence & Logout | Dev Build | `[ ]` | | |
| `QA-AUTH-04` | Two-Account Isolation | Expo Go / Dev Build | `[ ]` | | |
| `QA-AUTH-05` | Legacy Unverified Account | Expo Go / Dev Build | `[ ]` | | |
| `QA-CORE-01` | Project CRUD / Archive / Delete | Expo Go / Dev Build | `[ ]` | | |
| `QA-CORE-02` | Quick Note & Manual Overlap | Expo Go / Dev Build | `[ ]` | | |
| `QA-CORE-03` | Activity Edit & Undo Delete | Expo Go / Dev Build | `[ ]` | | |
| `QA-CORE-04` | Journal, Calendar & Search | Expo Go / Dev Build | `[ ]` | | |
| `QA-CORE-05` | Reflection & Reports Editor | Expo Go / Dev Build | `[ ]` | | |
| `QA-TIMER-01` | Timer Background & Force-Stop | **EAS Dev Build** | `[ ]` | | |
| `QA-TIMER-02` | Duplicate Timer & Discard | Expo Go / Dev Build | `[ ]` | | |
| `QA-SYNC-01` | Offline Capture & Reconnect | Expo Go / Dev Build | `[ ]` | | |
| `QA-SYNC-02` | Sync Conflict Resolution | Expo Go / Dev Build | `[ ]` | | |
| `QA-UI-01` | Keyboard, Theme & Layouts | **EAS Dev Build** | `[ ]` | | |
| `QA-NAV-01` | Android Hardware Back | **EAS Dev Build** | `[ ]` | | |
| `QA-NOTIF-01` | Notification Permissions | **EAS Dev Build** | `[ ]` | | |
| `QA-PRIV-01` | JSON Export & Account Delete | Expo Go / Dev Build | `[ ]` | | |
