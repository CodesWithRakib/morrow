# Morrow — Physical Android QA Execution Results

**Reference Test Plan:** [`docs/android-device-qa.md`](./android-device-qa.md)  
**Primary App:** Morrow (`Your work, remembered.`)  
**Scope:** Physical Android device QA tracking across **Expo Go** (`SESS-01`) and **EAS Development Build** (`SESS-02`, `com.morrow.app.dev`).

> [!IMPORTANT]
> **Strict Integrity Rules**
> - Every test case defaults to **`NOT RUN`** until executed manually on a physical Android device following the exact steps in [`docs/android-device-qa.md`](./android-device-qa.md).
> - **Never** mark a test **`PASS`** based on code inspection, TypeScript checks, ESLint, Expo Doctor, or Jest automated unit/integration tests.
> - **Never** fabricate timestamps, device outputs, Supabase database observations, or screenshots.
> - Tests requiring OS capabilities absent from the tested device (e.g., Android 13+ `POST_NOTIFICATIONS` on Android 10) or scenarios not explicitly executed on hardware remain **`BLOCKED`** / **`NOT TESTED`**.

---

## 1. Status Definitions

| Status | Meaning | When to Use |
| :--- | :--- | :--- |
| **`PASS`** | Executed on a physical Android device and all expected results + evidence checks were satisfied. | Physical device execution succeeded with verified observations. |
| **`FAIL`** | Executed on a physical Android device and actual behavior deviated from expected results, crashed, leaked data, or dropped persistence. | Log a reproducible bug in **Section 6**, link its `BUG-XXX` ID in Section 3, and attach evidence. |
| **`BLOCKED`** | Test could not be executed or fully completed due to an environmental, OS-version, build, or coverage constraint. | Use for `Expo Go` host limits (`SESS-01`), Android 13+ OS-only scenarios (`QA-NOTIF-01 Part B`) while testing on Android 10, or unexecuted steps (`QA-NAV-01`). |
| **`NOT RUN`** | Default initial state. Test has not yet been executed on a physical Android device. | Leave as `NOT RUN` until physically tested. |

---

## 2. Test Session & Device Profiles

| Session ID | Tester | Date (YYYY-MM-DD) | Device Model & Manufacturer | Android OS Version | Environment (`Expo Go` / `EAS Dev Build`) | Build / App Version & Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SESS-01` | User (Manual QA) | 2026-12-05 | `realme 5i` (realme) — 4GB RAM | Android 10 | `Expo Go` | Historical baseline Expo Go pass (`13/18 PASS`, `5/18 BLOCKED` pending EAS Dev Build). |
| `SESS-02` | User (Manual QA) | 2026-12-05 | `realme 5i` (realme) — 4GB RAM | Android 10 | `EAS Development Build` | Dev APK (`com.morrow.app.dev`, EAS `codeswithrakibs-team/morrow` `a137af03-f32a-4d7e-9dfb-84fae96d2141`, built from `9a32a68`) running latest Metro JS bundle. Verified `QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01` (12/12 + 5/5 layout + greeting), `QA-AUTH-02` Login/Signup/Forgot routes, and all Android 10 notification checks (`21/21` across Settings/Status, Switch stability, Time & Timezone, Reminders/Quiet Hours, Real Delivery). **Pending:** Android 13+ (`POST_NOTIFICATIONS`), `QA-NAV-01` 4-step Back exit matrix, and release/production build verification. |

> [!NOTE]
> **Build Reconciliation: Existing Dev Build vs. Current JS Bundle**
> - **Verified Native APK (`commit 9a32a68`):** Development APK (`com.morrow.app.dev`) installed and verified on `realme 5i` (Android 10). Zero changes to `package.json`, `app.config.ts`, or `eas.json` occurred since `9a32a68`; no fresh EAS Dev Build was required for `SESS-02` JS updates.
> - **Production / Staging Readiness:** `staging` and `production` (`com.morrow.app`) standalone builds have not yet been built or QA'd on device.

> [!NOTE]
> **Android 10 OS Limitation (`QA-NOTIF-01 Part B`)**
> - **Android 10 (API 29)** lacks the runtime `POST_NOTIFICATIONS` permission dialog introduced in Android 13 (API 33).
> - Therefore, while **all 21 Android 10 notification settings, switch stability, time/timezone, quiet hours, and real tray delivery checks passed** in `SESS-02`, **`QA-NOTIF-01` remains `BLOCKED` at the master-case level** until Part B (`POST_NOTIFICATIONS` prompt, `"Don't allow"` denial handling, non-spamming guardrail, and `"Open system settings"` recovery) is executed on physical/emulated **Android 13+** hardware.

---

## 3. Master QA Execution Tracking Matrix (All 18 Test Cases — Non-Overlapping Counts)

All 18 master test cases from [`docs/android-device-qa.md`](./android-device-qa.md) are preserved below in exact ID order. Overlapping sub-checks are mapped to their single parent ID (listed granularly in **Section 4**) to prevent double-counting.

### Phase A — Authentication & Two-Account Isolation (`QA-AUTH-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-AUTH-01` | Dev Signup & Onboarding | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-AUTH-02` | Invalid Creds & Duplicate | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` + `EAS Dev Build` | Duplicate/invalid creds passed (`SESS-01`); Login-default `"Already have an account"`, `"Sign up"` switch, & `"Forgot password"` re-verified `PASS` (`SESS-02`) | User-confirmed | — |
| `QA-AUTH-03` | Persistence & Logout | **EAS Dev Build** *(cold kill)* | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `EAS Dev Build` | Session restoration across close/reopen and post-sign-out non-resurrection confirmed `PASS` (`SESS-02`) | User-confirmed | — |
| `QA-AUTH-04` | Two-Account Isolation | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-AUTH-05` | Legacy Unverified Account *(if applicable)* | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass *(conditional case)* | User-confirmed | — |

### Phase B — Core Product Workflows (`QA-CORE-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-CORE-01` | Project CRUD / Archive / Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-CORE-02` | Quick Note & Manual Overlap | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-CORE-03` | Activity Edit & Undo Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-CORE-04` | Journal, Calendar & Search | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-CORE-05` | Reflection & Reports Editor | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |

### Phase C — Timer Lifecycle (`QA-TIMER-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-TIMER-01` | Timer Background & Force-Stop | **EAS Dev Build** | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `EAS Dev Build` | Background timer recovery, screen lock timer recovery, and Force Stop timer recovery all confirmed `PASS` (`SESS-02`) | User-confirmed | — |
| `QA-TIMER-02` | Duplicate Timer & Discard | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |

### Phase D — Offline Persistence & Supabase Sync (`QA-SYNC-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-SYNC-01` | Offline Capture & Reconnect | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |
| `QA-SYNC-02` | Sync Conflict Resolution | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |

### Phase E — Android UX, Back Navigation, Notifications & Privacy (`QA-UI-*`, `QA-NAV-*`, `QA-NOTIF-*`, `QA-PRIV-*`)

| Test ID | Feature | Required Environment | Status | Date | Device | Env Used (`Expo Go` / `Dev Build`) | Observations | Evidence Ref | Bug ID(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-UI-01` | Keyboard, Greeting, Theme & Dock Layout | **EAS Dev Build** | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `EAS Dev Build` | All 12 `QA-UI-01` checks + 5/5 Navigation & Layout checks (active tab, Bottom Sheet drag/dismiss, keyboard, bottom spacing, FloatingDock overlap) + personalized Today greeting confirmed `PASS` (`SESS-02`) | User-confirmed | — |
| `QA-NAV-01` | Android Hardware Back | **EAS Dev Build** *(standalone launcher exit)* | `BLOCKED` | — | realme 5i (Android 10, 4GB) | — | **NOT TESTED** as dedicated 4-step hardware Back matrix (notably child-tab Back → Today & root Today Back → Android launcher exit); topbar Back icon & BottomSheet dismiss passed inside UI checks | — | — |
| `QA-NOTIF-01` | Notification Settings, Delivery & OS Permission | **EAS Dev Build** + **Android 10 & Android 13+** | `BLOCKED` | 2026-12-05 | realme 5i (Android 10, 4GB) | `EAS Dev Build` *(Android 10 only)* | **Android 10 Part A: PASS** (21/21 confirmed: tray status/test/tap/foreground, switch stability, 12h/24h & timezone, custom/quiet/cancel schedules, real scheduled delivery & non-duplication). **Android 13+ Part B (`POST_NOTIFICATIONS` runtime prompt/denial): BLOCKED / NOT EXECUTED** (device runs Android 10). Android 10 manual system-settings disablement banner also unconfirmed. | User-confirmed Android 10 checks | — |
| `QA-PRIV-01` | JSON Export & Account Delete | Expo Go / Dev Build | `PASS` | 2026-12-05 | realme 5i (Android 10, 4GB) | `Expo Go` | Passed in `SESS-01` Expo Go pass | User-confirmed | — |

---

## 4. `SESS-02` Granular Physical Verification Log (`realme 5i`, Android 10, `EAS Dev Build`)

The granular check groups below map directly into the Master Matrix in Section 3 (without inflating the 18-case counts):

| Check Group | Physical Result (`SESS-02`) | Verified Sub-Items | Mapped Master Test ID |
| :--- | :---: | :--- | :---: |
| **Notification Settings & Status** | **`4 / 4 PASS`** | Notification status clarity; Test notification in Android tray; Notification tap navigation; Foreground notification behavior | `QA-NOTIF-01` *(Part A)* |
| **Switch Flickering** | **`4 / 4 PASS`** | Daily reminder stable; Other switches stable; Rapid toggling; Preferences persist after restart | `QA-NOTIF-01` *(Part A)* |
| **Time & Timezone** | **`4 / 4 PASS`** | 12-hour format; 24-hour format; Timezone display; Preferences persist after restart | `QA-NOTIF-01` *(Part A)* |
| **Reminder & Quiet Hours** | **`4 / 4 PASS`** | Custom reminder time; Old schedule replaced on edit; Schedule cancelled when disabled; Quiet Hours behavior | `QA-NOTIF-01` *(Part A)* |
| **Real Notification Delivery** | **`5 / 5 PASS`** | Scheduled notification delivered; Correct notification content; Notification tap opens app; No duplicate notifications; Cancelled reminder does not deliver stale notification | `QA-NOTIF-01` *(Part A)* |
| **Navigation & Layout** | **`5 / 5 PASS`** | Active tab highlighting; Bottom Sheet drag/dismiss; Keyboard behavior; Bottom spacing; `FloatingDock` non-overlap | `QA-UI-01` |
| **Today & Authentication** | **`4 / 4 PASS`** | Today greeting & display name (`QA-UI-01`); `"Already have an account"` opens Login directly, Sign-up navigation, & Forgot Password (`QA-AUTH-02`) | `QA-UI-01`, `QA-AUTH-02` |
| **Timer Lifecycle Recovery** | **`3 / 3 PASS`** | Background timer recovery; Screen lock timer recovery; Force Stop timer recovery | `QA-TIMER-01` |
| **Auth Lifecycle & Exit** | **`PASS`** | Auth session restoration & sign-out non-resurrection | `QA-AUTH-03` |
| **`QA-UI-01` Extended Suite** | **`12 / 12 PASS`** | Keyboard, safe area, navigation, layout, scrolling, stability, and data persistence | `QA-UI-01` |
| **Android 13+ Runtime Permissions** | **`BLOCKED / NOT EXECUTED`** | `POST_NOTIFICATIONS` contextual prompt, `"Don't allow"` denial handling, `"Open system settings"` return flow | `QA-NOTIF-01` *(Part B)* |
| **Android Hardware Back Exit Matrix** | **`NOT TESTED`** | Explicit 4-step hardware Back test (child tab → Today, root Today → launcher exit, dirty form Back guards) | `QA-NAV-01` |

---

## 5. Automated & Code-Level Verification (Separate from Physical Device QA)

> Automated suites validate logic and UI bindings in Node/Jest mocks only and **never replace physical hardware verification**.

| Verification Layer | Command | Observed Scope & Outcome |
| :--- | :--- | :--- |
| **TypeScript Static Check** | `npm run typecheck` | `tsc --noEmit` — exit `0` |
| **ESLint Static Analysis** | `npm run lint` | `eslint .` — exit `0` (`0` errors, `0` warnings) |
| **Expo Project Diagnostics** | `npx expo-doctor` | `20/20` checks passed |
| **Automated Jest Test Suite** | `npm test` | **14/14 suites, 73/73 tests passing** (`node:sqlite` + RNTL + mocked Expo native modules) |

---

## 6. How to Report Reproducible Bugs & Bug Log

Follow standard reproduction rules (bug ID `BUG-XXX`, deterministic repro steps, device/OS/build context, redacted logs/screenshots, severity `P0`–`P3`).

| Bug ID | Related Test ID | Severity | Summary | Environment / Device | Repro Steps | Expected vs. Actual | Evidence Ref | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| _None logged in `SESS-02` final pass_ | — | — | Previously observed issues (Switch flicker, `ExpoNotificationChannel` rejection, navbar shadow/active capsule, modal scrim cut-off, BottomSheet tap/flicker, header alignment, Start/End responsiveness, duplicate Time Format card) were resolved in code and confirmed in `SESS-02` checks. | — | — | — | — | — |

---

## 7. Final Release-Readiness Summary

| Metric | Count | Percentage |
| :--- | :---: | :---: |
| **Total Master Test Cases** | **18** | **100.0%** |
| **`PASS`** | **16** | **88.9%** |
| **`FAIL`** | **0** | **0.0%** |
| **`BLOCKED` / `NOT TESTED`** | **2** | **11.1%** |
| **`NOT RUN`** | **0** | **0.0%** |

*(Of the 16 `PASS` master cases, 3 Dev-Build cases [`QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01`] and updated `QA-AUTH-02` flows passed on `realme 5i` Android 10 `EAS Dev Build`; `QA-NOTIF-01` passed all 21 Android 10 checks but remains `BLOCKED` pending Android 13+ runtime permission validation.)*

### Remaining Untested / Blocked Physical Scenarios
1. **Android 13+ (`API 33+`) Notification Permission Tests (`QA-NOTIF-01 Part B` — `BLOCKED / NOT EXECUTED`):** Runtime `POST_NOTIFICATIONS` prompt timing, `"Don't allow"` denial handling, non-spamming prompt rule, `"Open system settings"` recovery, and banner clear on return.
2. **Android 10 System Settings Manual Disablement (`QA-NOTIF-01 Part A Step 5` — `NOT TESTED` explicitly):** Manually revoking notifications in Android 10 System Settings and verifying `"Notifications are turned off"` banner appears/clears on app resume.
3. **Android Hardware Back Button Matrix (`QA-NAV-01` — `BLOCKED / NOT TESTED`):** Explicit verification of child tab → Today Back transition and root Today → Android launcher clean exit (without looping), plus all dirty-form Back discard guards on `com.morrow.app.dev`.
4. **Custom Scheme Deep Links & Production Release Build (`APK`/`AAB` without Metro):** `morrow-dev://auth/callback`, `morrow-dev://auth/reset`, and a standalone `staging` / `production` build (`com.morrow.app`) without Metro attached have not yet been executed on device.

### Release Gate Checklist

- [x] **Expo Go Functional Pass (`SESS-01` / `realme 5i` / Android 10):** 13 Expo Go-compatible cases passed.
- [x] **Android 10 `EAS Dev Build` Core Native Flows (`SESS-02` / `realme 5i`):** `QA-AUTH-03`, `QA-TIMER-01`, `QA-UI-01` (12/12 + 5/5 nav/layout + greeting), `QA-AUTH-02` Login flow, and `QA-NOTIF-01` Part A (`21/21` Android 10 notification checks) confirmed `PASS`.
- [ ] **Android 13+ (`API 33+`) Runtime Notification Gate (`QA-NOTIF-01 Part B`):** `BLOCKED` — requires Android 13+ hardware/emulator test before public Play Store release.
- [ ] **Full Hardware Back & Deep-Link / Standalone Release Gate (`QA-NAV-01` + `production`/`staging` APK/AAB):** Pending standalone APK verification without Metro.
- [x] **Zero Open `P0` / `P1` Defects (`SESS-01` + `SESS-02` Executed Scope):** 0 open failures recorded.

**Current Release Decision:** `CONDITIONAL HOLD — Android 10 Dev Build Core, Timer, UI & Notification Delivery Passed (16/18 Master Cases PASS); Release Blocked Pending Android 13+ POST_NOTIFICATIONS, QA-NAV-01 Hardware Back Exit, & Standalone Staging/Production Build Verification`
