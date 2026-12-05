# Morrow — Physical Android QA Execution Results

**Reference Test Plan:** [`docs/android-device-qa.md`](./android-device-qa.md)  
**Primary App:** Morrow (`Your work, remembered.`)  
**Scope:** Physical Android device QA tracking across **Expo Go** (initial pass) and **EAS Development Build** (native/standalone validation).

> [!IMPORTANT]
> **Strict Integrity Rules**
> - Every test case defaults to **`NOT RUN`** until executed manually on a physical Android device following the exact steps in [`docs/android-device-qa.md`](./android-device-qa.md).
> - **Never** mark a test **`PASS`** based on code inspection, TypeScript checks, ESLint, Expo Doctor, or Jest automated unit/integration tests.
> - **Never** fabricate timestamps, device outputs, Supabase database observations, or screenshots.
> - Tests requiring native Android capabilities unavailable in Expo Go must be marked **`BLOCKED`** during an Expo Go-only pass (with the blocker noted) until re-tested on an **EAS Development Build**.

---

## 1. Status Definitions

| Status | Meaning | When to Use |
| :--- | :--- | :--- |
| **`PASS`** | Executed on a physical Android device and all expected results + evidence checks were satisfied. | Physical device execution succeeded with zero regressions and verified evidence saved. |
| **`FAIL`** | Executed on a physical Android device and actual behavior deviated from expected results, crashed, leaked data, or dropped persistence. | Log a reproducible bug in **Section 5**, link its `BUG-XXX` ID in the tracking table, and attach evidence. |
| **`BLOCKED`** | Test could not be executed or completed due to an environmental, build, account, or dependency constraint. | Use during **Expo Go** runs for Dev-Build-only tests (`QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01`, `QA-NAV-01`, `QA-NOTIF-01`), or if an upstream blocker (e.g., broken login) prevents running downstream tests. |
| **`NOT RUN`** | Default initial state. Test has not yet been executed on a physical Android device. | Leave as `NOT RUN` until physically tested. |

---

## 2. Test Session & Device Profiles

Record each physical Android test device and runtime build used before updating Section 3.

| Session ID | Tester | Date (YYYY-MM-DD) | Device Model & Manufacturer | Android OS Version | Environment (`Expo Go` / `EAS Dev Build`) | Build / App Version & Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SESS-01` | User (Manual QA) | 2026-12-05 | `realme 5i` (realme) — 4GB RAM | Android 10 | `Expo Go` | Expo Go pass completed (`13/18 PASS`, `5/18 BLOCKED` pending EAS Dev Build) |
| `SESS-02` | User (Manual QA) | 2026-12-05 _(in progress)_ | `realme 5i` (realme) — 4GB RAM (+ Android 13+ TBD) | Android 10 (+ Android 13+ TBD) | `EAS Development Build` | Built & installed `com.morrow.app.dev` from `codeswithrakibs-team/morrow` (`a137af03-f32a-4d7e-9dfb-84fae96d2141`, commit `9a32a68`). App launch & auth session restoration after close/reopen confirmed; full native pass pending via Metro JS reload. |

> [!NOTE]
> **Build Reconciliation: Existing Dev Build vs. Post-Build Code Changes**
> - **Verified Existing Build (`commit 9a32a68`):** EAS project `codeswithrakibs-team/morrow` (`a137af03-f32a-4d7e-9dfb-84fae96d2141`) linked, cloud `development` env vars verified, `eas project:info` succeeded, Development APK (`com.morrow.app.dev`) installed on **realme 5i (Android 10)**, launch & close/reopen session restoration observed.
> - **Code Changes Made After That Build (JS/TS Only):** P0/P1/P2 optimizations, SQLite migration v3, `MiniTimerBar`, `ActiveTimerLiveClock`, `keepPreviousData` search smoothness, `syncEngine` idempotency-key race guard, and regression tests.
> - **New Build Requirement:** **Not required for `SESS-02` Dev-Client QA** — zero changes to `package.json`, `app.config.ts`, or `eas.json` occurred after `9a32a68`. Launch `npm run start:dev-client` to test all new JS/TS + SQLite v3 changes on the already-installed APK. A fresh EAS build is only needed for `staging`/`production` tracks or if native dependencies/plugins change later.

> [!NOTE]
> **Android 10 + Expo Go Limitation (`QA-NOTIF-01`)**
> - **Android 10 (API 29)** does **not** have the runtime `POST_NOTIFICATIONS` permission dialog (introduced in Android 13 / API 33); notifications are granted by default at install time and can only be turned off manually in Android System Settings.
> - In **Expo Go**, notification settings and channels belong to the shared Expo Go host container rather than `com.morrow.app.dev`.
> - Consequently, `QA-NOTIF-01` Step 2 (OS `Don't allow` prompt) cannot be exercised on **realme 5i (Android 10)** in Expo Go; an **EAS Development Build** on **Android 13+** is required for full runtime permission denial testing (while an EAS Development Build on Android 10 can only test manual system-settings disablement and quiet hours).

---

## 3. QA Execution Tracking Matrix (All 18 Test Cases)

All 18 test cases from [`docs/android-device-qa.md`](./android-device-qa.md) are preserved below in exact ID order.

### Phase A — Authentication & Two-Account Isolation (`QA-AUTH-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-AUTH-01` | Dev Signup & Onboarding | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-AUTH-02` | Invalid Creds & Duplicate | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-AUTH-03` | Persistence & Logout | Dev Build *(recommended; cold launcher kill)* | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` / `EAS Dev Build` *(partial)* | User confirmed app launched and restored auth session after close/reopen on installed `com.morrow.app.dev` APK; pending full Sign-out + post-sign-out cold-kill non-resurrection (`Steps 3–4`) verification before marking PASS | User-confirmed launch & restore | — |
| `QA-AUTH-04` | Two-Account Isolation | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-AUTH-05` | Legacy Unverified Account *(if applicable)* | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass *(conditional case)* | User-confirmed (none attached) | — |

### Phase B — Core Product Workflows (`QA-CORE-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-CORE-01` | Project CRUD / Archive / Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-CORE-02` | Quick Note & Manual Overlap | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-CORE-03` | Activity Edit & Undo Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-CORE-04` | Journal, Calendar & Search | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-CORE-05` | Reflection & Reports Editor | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |

### Phase C — Timer Lifecycle (`QA-TIMER-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-TIMER-01` | Timer Background & Force-Stop | **EAS Dev Build** | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Blocked in Expo Go: force-stopping kills shared Expo Go host container; requires EAS Dev Build (`com.morrow.app.dev`) | — | — |
| `QA-TIMER-02` | Duplicate Timer & Discard | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |

### Phase D — Offline Persistence & Supabase Sync (`QA-SYNC-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-SYNC-01` | Offline Capture & Reconnect | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |
| `QA-SYNC-02` | Sync Conflict Resolution | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |

### Phase E — Android UX, Back Navigation, Notifications & Privacy (`QA-UI-*`, `QA-NAV-*`, `QA-NOTIF-*`, `QA-PRIV-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-UI-01` | Keyboard, Theme & Layouts | **EAS Dev Build** *(edge-to-edge native window)* | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Blocked in Expo Go: edge-to-edge native window, status/nav bar insets, and `windowSoftInputMode` require EAS Dev Build | — | — |
| `QA-NAV-01` | Android Hardware Back | **EAS Dev Build** *(standalone launcher exit)* | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Blocked in Expo Go: standalone launcher exit behavior on Back press requires EAS Dev Build | — | — |
| `QA-NOTIF-01` | Notification Permissions | **EAS Dev Build** + **Android 13+** *(no `POST_NOTIFICATIONS` runtime prompt on Android 10)* | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Blocked by Expo Go shared container & Android 10 limitation (lacks runtime `POST_NOTIFICATIONS` prompt introduced in Android 13) | — | — |
| `QA-PRIV-01` | JSON Export & Account Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | User confirmed PASS in Expo Go pass | User-confirmed (none attached) | — |

---

## 4. Recommended Execution Order

1. **Expo Go Pass (13 core/sync/privacy cases + conditional `QA-AUTH-05`):**
   - Start with `QA-AUTH-01`, `QA-AUTH-02`, `QA-AUTH-04`, `QA-CORE-01`, `QA-CORE-02`.
   - Continue with `QA-CORE-03`, `QA-CORE-04`, `QA-CORE-05`, `QA-TIMER-02`, `QA-SYNC-01`, `QA-SYNC-02`, `QA-PRIV-01` (and `QA-AUTH-05` if testing a pre-existing unverified Supabase user).
   - Mark `QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01`, `QA-NAV-01`, and `QA-NOTIF-01` as **`BLOCKED`** during the Expo Go-only pass (Reason: *Requires EAS Development Build for native launcher/edge-to-edge/notification parity*).
2. **EAS Development Build Pass (all 5 native-dependent cases + regression check):**
   - Execute `QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01`, `QA-NAV-01`, and `QA-NOTIF-01`, plus any failed/blocked items from the Expo Go pass.

---

## 5. How to Report Reproducible Bugs

Whenever a test case fails or reveals an unexpected UX/data defect:

1. **Assign a Sequential Bug ID** (`BUG-001`, `BUG-002`, ...) and link it in the `Bug ID(s)` column of **Section 3**.
2. **Capture Deterministic Steps to Reproduce** starting from a clean or clearly defined state (logged-in account, online/offline state, active project/timer).
3. **Record Environment Details**: Device model, Android OS version, `Expo Go` vs. `EAS Dev Build`, Metro commit/branch, and network state (Wi-Fi / Cellular / Airplane Mode).
4. **Collect Evidence Before Retrying or Clearing Data**:
   - Screenshot or screen recording (`MP4`) of the UI failure or error banner.
   - Relevant Metro console logs or Android `adb logcat` stack traces (`ReactNativeJS`, `SQLite`, `Supabase`).
   - Supabase table state screenshot or SQL query result if sync/RLS is involved.
   - **Security rule:** Redact all JWTs, refresh tokens, passwords, email addresses (if public), and `.env` keys before attaching logs or screenshots.
5. **Assign Severity**:
   - **`P0 — Blocker`**: Crash on launch, data loss, cross-account data leak / RLS bypass, broken auth preventing app use.
   - **`P1 — Critical`**: Core workflow broken (sync stuck, timer lost on restart, export/delete fails, unreadable keyboard overlap blocking submit).
   - **`P2 — Major`**: Degraded UX with workaround (visual misalignment, unclear error text, minor flicker).
   - **`P3 — Minor`**: Cosmetic polish or copy typo.

### Bug Log

| Bug ID | Related Test ID | Severity | Summary | Environment / Device | Repro Steps | Expected vs. Actual | Evidence Ref | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| _None logged yet_ | — | — | — | — | — | — | — | — |

---

## 6. Final Release-Readiness Summary

| Metric | Count | Percentage |
| :--- | :---: | :---: |
| **Total Test Cases** | **18** | **100%** |
| **`PASS`** | 13 | 72.2% |
| **`FAIL`** | 0 | 0% |
| **`BLOCKED`** | 5 | 27.8% |
| **`NOT RUN`** | 0 | 0% |

### Release Gate Checklist

- [x] **Expo Go Functional Pass Complete (`realme 5i` / Android 10):** All 13 Expo Go-compatible cases passed (`QA-AUTH-01`, `QA-AUTH-02`, `QA-AUTH-04`, `QA-AUTH-05`, `QA-CORE-01`..`05`, `QA-TIMER-02`, `QA-SYNC-01`..`02`, `QA-PRIV-01`) with 0 open `P0`/`P1` bugs reported.
- [ ] **EAS Development Build Pass Complete (`SESS-02`):** Development APK (`com.morrow.app.dev`) is built, installed on `realme 5i`, and passed initial launch + session restoration; remaining full `QA-AUTH-03` (sign-out non-resurrection), `QA-TIMER-01`, `QA-UI-01`, `QA-NAV-01`, and `QA-NOTIF-01` (Android 10 settings/quiet hours + Android 13+ runtime `POST_NOTIFICATIONS`) checks remain open.
- [x] **Zero Open `P0` / `P1` Defects (Expo Go Scope):** 0 defects reported during Expo Go pass (re-verify after EAS Development Build pass).
- [x] **RLS & Account Deletion Verified on Device:** `QA-AUTH-04` and `QA-PRIV-01` confirmed `PASS` on `realme 5i` (Expo Go).

**Current Release Decision:** `CONDITIONAL HOLD — Expo Go Pass Complete (13/18 PASS); EAS Dev Build Installed & Restores Session; 5 Native Cases + Post-Build JS Regressions Pending SESS-02`  
**Automated Baseline Note:** Code-level checks (`typecheck`, `lint`, `Jest`, `expo-doctor`) and Expo Go functional tests do **not** replace standalone/EAS Development Build verification.

> [!NOTE]
> **Post-Expo-Go & Post-`d1a5809` UX/UI Code Improvements Logged (2026-12-05 — Physical Re-Verification Required):**
> Following the initial Expo Go pass (`SESS-01`) and commit `d1a5809`, performance, reliability, UX, notification settings, bottom-navigation, draggable sheet, greeting, auth navigation, and SQLite v3 migration optimizations were implemented (documented in [`docs/product-improvement-roadmap.md`](./product-improvement-roadmap.md), [`docs/performance-audit.md`](./performance-audit.md), and [`docs/ux-improvements.md`](./ux-improvements.md)). Because `package.json`, `app.config.ts`, and `eas.json` did not change, **no new EAS Development Build is required**—load these JS/TS changes via `npm run start:dev-client` on `com.morrow.app.dev`. During the upcoming **EAS Development Build (`SESS-02`)** pass, physically re-verify:
> - Notification tray status clarity, `Send test notification`, zero `ON → OFF → ON` switch flicker, `12h`/`24h` time format persistence, live timezone display (`Asia/Dhaka (UTC+06:00)`), & Android TimePicker (`QA-NOTIF-01`)
> - `FloatingDock` active tab pill visibility, zero behind/below dock content bleed, non-excessive bottom spacing (`MiniTimerBar` on & off), personalized Today greeting, & draggable snap/dismiss `BottomSheet` (`QA-UI-01`)
> - `"I already have an account"` opening Login directly (`Welcome back`) with `"Don’t have an account? Sign up"` (`QA-AUTH-02`)
> - Persistent `MiniTimerBar` across non-Today tabs + isolated `ActiveTimerLiveClock` (`QA-TIMER-01`)
> - SQLite v3 migration upgrade & `PRAGMA foreign_keys = ON` + `WAL` mode (`QA-SYNC-01`, `QA-CORE-01`)
> - `DailyReflection` autosave without focus loss (`QA-CORE-05`), `Reports` Saved Archive, `Search` `FlatList`, and draggable `BottomSheet` keyboard clearance (`QA-UI-01`).
