# Phase 0.5 Architecture Readiness Report

**Date:** 2026-12-05  
**Scope:** Architecture verification, risk audit, test baseline, FTS5 probe, and Phase 1 contract lock  
**Code / Migration Changes Made:** **Zero** (`src/`, `app/`, `supabase/` untouched)

---

## 1. Completion Gate Checklist

| Gate Criterion | Status | Evidence Document |
|---|---|---|
| All 5 locked ADRs (`ADR-001`–`ADR-005`) documented with rationale & consequences | **PASS** | [`architecture-decisions.md`](./architecture-decisions.md) |
| P0 pull ownership & account-switch race audited with code evidence + remediation plan | **PASS** | [`sync-risk-remediation-plan.md`](./sync-risk-remediation-plan.md) (§1) |
| P0 `keep_local` conflict resolution audited with invariants + regression test spec | **PASS** | [`sync-risk-remediation-plan.md`](./sync-risk-remediation-plan.md) (§2) |
| P1 dead-letter recovery & visibility specified | **PASS** | [`sync-risk-remediation-plan.md`](./sync-risk-remediation-plan.md) (§3) |
| `notification-settings.test.tsx` 5000ms timeout investigated & baseline documented | **PASS** | [`test-baseline.md`](./test-baseline.md) |
| FTS5 verified across `node:sqlite`, `expo-sqlite` Android/iOS build configs, and Web fallback | **PASS** | [`fts5-compatibility-report.md`](./fts5-compatibility-report.md) |
| Database migration order, RLS, JSONB, cursor bootstrap & account cleanup verified | **PASS** | [`database-and-sync-migration-plan.md`](./database-and-sync-migration-plan.md) & [`phase-1-implementation-contract.md`](./phase-1-implementation-contract.md) |
| AI trust boundaries, server quotas & threat scenarios reviewed | **PASS** | [`ai-trust-and-security-contract.md`](./ai-trust-and-security-contract.md) |
| Phase 1 tickets (`MOR-001`–`MOR-005`) locked with full implementation contracts | **PASS** | [`phase-1-implementation-contract.md`](./phase-1-implementation-contract.md) |

---

## 2. Summary of Key Findings & Verified Facts

1. **Test Baseline Status:**
   - `npm run typecheck`: **0 errors**.
   - `npm run lint`: **0 errors, 0 warnings**.
   - `npm test -- --runInBand --silent`: **14/14 suites, 73/73 tests passing (`25.554 s`)**.
   - `npx jest src/testing/__tests__/notification-settings.test.tsx --verbose`: **4/4 tests passing (`17.684 s`)**; Test 1 takes `1094 ms` standalone due to cold React 19 / RNTL / TanStack Query initialization + multiple async `waitFor` cycles, and timed out at `5000 ms` only under heavy CPU contention when `tsc` + `eslint` ran concurrently with parallel Jest workers. Additionally, Test 1 lacks an explicit timezone/profile mock if executed on a `UTC` CI runner. Minimal test-hygiene fix scheduled in `MOR-005`.
2. **FTS5 Compatibility:**
   - `node:sqlite` (Node `v26.8.1`, SQLite `3.53.4`) supports FTS5 `unicode61`, `MATCH`, `bm25()`, and sync triggers cleanly.
   - `expo-sqlite ~58.0.18` compiles `-DSQLITE_ENABLE_FTS5=1` by default on both Android and iOS (`SQLite 3.53.3`).
   - `expo-sqlite` Web (`wa-sqlite.wasm`) does **not** include FTS5 by default. Therefore, migration v5 MUST probe FTS5 capability first and `memoryRepository.searchMemories` MUST support indexed `LIKE` fallback.
3. **Critical P0 Sync Risks Uncovered (To Fix in `MOR-005`):**
   - `syncEngine.ts` pull lookups (`lines 238, 252, 268`) omit `user_id` filtering, `applyRemoteRowToSqlite` does not assert `row.user_id === userId`, and `executeSyncNow` does not re-check active session/sign-out before committing pulled rows.
   - `syncEngine.resolveConflict(..., 'keep_local')` (`lines 376–396`) bumps version only in a newly inserted `sync_outbox` row without updating the local SQLite table's `version`/`updated_at` and without coalescing via `enqueueOutboxMutation`.
4. **Database & Account Lifecycle Verification:**
   - Parent-child order (`profiles` → `projects` → `activities` → `time_sessions` → `daily_notes` → `saved_reports` → `reminders` → `memory_sources` → `memory_items` → `memory_relations` → `ai_artifacts`) prevents SQLite/PostgreSQL FK failures.
   - Cross-user FK triggers in PostgreSQL + `user_id` scoping in SQLite + `delete_own_account()` ordered deletion guarantee zero cross-account memory leakage on shared devices or account deletion.
   - `memory_sync_bootstrapped` one-time cursor bootstrap prevents upgrading v3→v4 users from missing cloud memories created on another device.

---

## 3. Remaining External / Environment Blockers (Non-Blocking for Phase 1)

1. **Android Emulator / Physical Device Unavailable on Host:** Per [`docs/KNOWN-ISSUES.md`](../KNOWN-ISSUES.md), Android SDK / `adb` / emulator is not installed on the current workstation. Native Android SQLite FTS5 runtime verification and Maestro E2E runs require an EAS build + physical device or emulator in Phase 5.
2. **Live Supabase Credentials & Edge Secrets:** Live deployment of `0003`/`0004` migrations and `ai-gateway` Edge Function (Phase 4) requires user-supplied Supabase project credentials and server-side AI provider keys.

---

## 4. Recommended Next Action

Phase 0.5 is complete and Phase 1 is ready for execution in strict ticket order:

1. Start **`MOR-001`** (`src/domain/entities/index.ts`, `src/domain/schemas/index.ts`, `src/testing/__tests__/schemas.test.ts`) to establish the Work Memory TypeScript & Zod contracts.
2. Proceed sequentially through **`MOR-002`** → **`MOR-003`** → **`MOR-004`** → **`MOR-005`** per [`phase-1-implementation-contract.md`](./phase-1-implementation-contract.md).
