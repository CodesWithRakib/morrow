# Deterministic Test Baseline & Timeout Investigation

**Audit Date:** 2026-12-05  
**Target Suite Investigated:** [`src/testing/__tests__/notification-settings.test.tsx`](../../src/testing/__tests__/notification-settings.test.tsx)

---

## 1. Baseline Command Results

| Check | Command | Result | Duration / Counts | Notes |
|---|---|---|---|---|
| **Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS** | `0` errors | Strict TypeScript clean |
| **Lint** | `npm run lint` (`eslint .`) | **PASS** | `0` errors, `0` warnings | ESLint clean |
| **Jest (Sequential)** | `npm test -- --runInBand --silent` | **PASS** | `14/14` suites, `73/73` tests (`25.554 s`) | `notification-settings.test.tsx` passed `4/4` |
| **Jest (Standalone Target)** | `npx jest src/testing/__tests__/notification-settings.test.tsx --verbose` | **PASS** | `1/1` suite, `4/4` tests (`17.684 s`) | Test 1: `1094 ms`; Tests 2–4: `114 ms`, `106 ms`, `139 ms` |
| **Jest (Parallel — Isolated)** | `npm test -- --silent` | **PASS** | `14/14` suites, `73/73` tests (`20.456 s`) | `notification-settings.test.tsx`: `18.546 s` |
| **Jest (Parallel — Under Heavy CPU Contention)** | `npm test -- --silent` (while `tsc` + `eslint` ran concurrently) | **FAIL (Timeout)** | `13/14` suites, `72/73` passed, `1` failed (`137.075 s`) | Test 1 in `notification-settings.test.tsx` exceeded `5000 ms` (`suite time: 129.274 s`) |

**Baseline Verdict:** **Conditionally clean / timing-sensitive under CPU contention.** While the logic passes deterministically in standalone, `--runInBand`, and uncontested parallel runs (`73/73`), Test 1 in `notification-settings.test.tsx` has a `~1.1s` cold-start cost that leaves insufficient margin against Jest's `5000ms` per-test timeout when Jest workers contend for CPU. Treat the parallel baseline as **sensitive to worker contention** until the minimal test hygiene fix below is applied in Phase 1.

---

## 2. Investigation of `notification-settings.test.tsx` Timeout

### 2.1 Which Test Timed Out?
- **Test name:** `switch turns ON immediately without ON -> OFF -> ON flicker during delayed persistence` (`lines 85–116`).
- **Error observed:** `Exceeded timeout of 5000 ms for a test` at `test(...)` (`line 85`).

### 2.2 Root Cause Analysis (Verified Against Code)
Inspected [`notification-settings.test.tsx`](../../src/testing/__tests__/notification-settings.test.tsx) (`lines 1–223`), [`useNotificationSettingsController.ts`](../../src/features/notifications/useNotificationSettingsController.ts) (`lines 71–345`), and [`jest.setup.ts`](../../src/testing/jest.setup.ts):

1. **Not a fake-timer or mock deadlock:**
   - Neither `notification-settings.test.tsx` nor `jest.setup.ts` uses `jest.useFakeTimers()`.
   - All `expo-notifications` functions are mocked as resolved promises in `jest.setup.ts` (`lines 25–37`).
   - Standalone execution proves the test completes cleanly in `1094 ms`, while Tests 2–4 take only `106–139 ms`.
2. **Cold First-Test Initialization + `waitFor` Polling Budget:**
   - Test 1 is the first test in `notification-settings.test.tsx`, executing the first `await renderNotificationsScreen()` (`React 19` + `@testing-library/react-native v14` async `render` + `@tanstack/react-query` `QueryClient` mount + `SafeAreaProvider` + `NotificationPreferencesScreen` JSX tree + `lucide-react-native` icons + `useNotificationSettingsController` mount `useEffect`).
   - On mount, `useNotificationSettingsController` invokes `refreshSystemState()` (two async calls: `getNotificationPermissionStatus()` + `getScheduledNotificationsCount()`) concurrently with `remindersQuery` (`reminderRepository.list`).
   - Test 1 then runs two `waitFor(...)` loops (`lines 98–101` and `113–115`) plus `await fireEvent(...)` (`line 103`) and `await act(...)` (`lines 109–111`). Under multi-worker CPU contention (`129s` total suite wall-clock time vs `17.7s` standalone), worker thread scheduling + React 19 `act()`/`waitFor` microtask flushing stretches that `1.1s` cold path past `5000ms`.
3. **Secondary Contributing Factor — Uncleaned `SYNC_DEBOUNCE_MS` (`900ms`) Real Timer & Shared `AppState` Listener:**
   - In `useNotificationSettingsController.ts` line 223, resolving `resolveUpsert` triggers `scheduleCloudSyncDebounced()`, which creates a real `900ms` `setTimeout` (`SYNC_DEBOUNCE_MS = 900`).
   - `unmount` clears `syncTimerRef.current` in `useEffect` cleanup (`lines 99–101`), which runs during RNTL's automatic `afterEach(cleanup)`. However, if Jest worker event loop stalls or `cleanup` runs after async ticks, pending React Query / `AppState` / debounce work adds microtask jitter between tests.
   - Also note `notification-settings.test.tsx` does **not** mock `getDeviceTimezoneSummary`: if a test machine's OS timezone differs from `'Asia/Dhaka'` (hardcoded in `mockAuthState.profile.timezone` at line 17), `refreshSystemState()` triggers an unexpected `profileRepository.updateProfile()` SQLite call! (On this workstation, system TZ happens to be `Asia/Dhaka`, so that branch did not fire, though on CI runners in `UTC` it will call `profileRepository.updateProfile` against an uninitialized SQLite mock unless mocked!)

---

## 3. Reproduction Commands

- **Standalone pass:**
  ```powershell
  npx jest src/testing/__tests__/notification-settings.test.tsx --verbose
  ```
- **Sequential full baseline pass:**
  ```powershell
  npm test -- --runInBand --silent
  ```
- **Parallel full suite pass (uncontested):**
  ```powershell
  npm test -- --silent
  ```
- **Contention reproduction (triggered 5000ms timeout):**
  Running `npm test -- --silent` concurrently with `tsc --noEmit` + `eslint .` or capping worker resources (`--maxWorkers=4` under background CPU load).

---

## 4. Recommended Minimal Fix (For Phase 1 — Do Not Apply in Phase 0.5)

1. **Mock `profileRepository.updateProfile` (or `getDeviceTimezoneSummary`) in `notification-settings.test.tsx`:** Prevents accidental SQLite dependency on CI runners running in `UTC` instead of `Asia/Dhaka`.
2. **Pre-warm or explicit `cleanup()` + `useFakeTimers` / `SYNC_DEBOUNCE_MS` handling (or deterministic flush):**
   - Explicitly spy/mock `triggerSync` and clear timers or use `jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })` / flush `syncTimerRef` cleanly so the `900ms` debounce never lingers across tests.
   - Optionally move heavy component/screen suites in CI to `--maxWorkers=2` (or `--runInBand`, which runs the entire 14-suite codebase in `25.5s` vs `20.5s` parallel with near-zero memory contention).
3. **Do NOT simply bump `jest.setTimeout(30000)`** as the sole fix; fixing the timezone mock and debounce determinism keeps individual tests well under `1500ms`.
