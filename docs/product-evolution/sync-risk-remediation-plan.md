# Sync Risk Remediation Plan (P0 / P1 Findings)

This document records verified sync, ownership, conflict-resolution, and outbox findings from inspecting [`syncEngine.ts`](../../src/infrastructure/sync/syncEngine.ts), [`syncPolicy.ts`](../../src/domain/services/syncPolicy.ts), [`outboxHelper.ts`](../../src/infrastructure/sqlite/repositories/outboxHelper.ts), [`notesAndReportsRepository.ts`](../../src/infrastructure/sqlite/repositories/notesAndReportsRepository.ts), [`useAuthAndSync.tsx`](../../src/features/shared/useAuthAndSync.tsx), and [`0002_rls_and_functions.sql`](../../supabase/migrations/0002_rls_and_functions.sql).

> **Note:** No source code has been modified in Phase 0.5. All items below are **documented findings and required Phase 1 (`MOR-005`) remediation contracts** — they are NOT yet fixed in code.

---

## 1. P0 Finding: Pull Ownership & Account-Switch Race

### 1.1 Exact Code Evidence

1. **Supabase Remote Query (`syncEngine.ts` lines 209–216):**
   - `executeSyncNow(userId)` sets `ownerCol = table === 'profiles' ? 'id' : 'user_id'` and queries:
     `supabase.from(table).select('*').eq(ownerCol, userId).gt('updated_at', cursor).order('updated_at', { ascending: true })`.
   - **Supabase RLS check:** [`0002_rls_and_functions.sql`](../../supabase/migrations/0002_rls_and_functions.sql) lines 91–153 enables and **forces** RLS on all 8 tables (`profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata`) with `SELECT USING (auth.uid() = id)` or `(auth.uid() = user_id)`.
   - **Verdict on server layer:** Remote `SELECT` is protected by both `.eq(ownerCol, userId)` AND PostgreSQL RLS (`auth.uid()`).

2. **Local Pull Lookup Missing `user_id` Condition (`syncEngine.ts` lines 237–254 & 265–269):**
   - Line 238:
     ```sql
     SELECT updated_at, version FROM ${table} WHERE id = ?;
     ```
   - Line 252:
     ```sql
     SELECT * FROM ${table} WHERE id = ?;
     ```
   - Line 268 (`UPDATE sync_conflicts`):
     ```sql
     UPDATE sync_conflicts
     SET local_payload_json = ?, server_payload_json = ?, detected_at = ?
     WHERE id = ?;
     ```
     *(Line 256 filters `user_id = ?`, but line 268 omits `AND user_id = ?`.)*
   - **Why RLS alone is insufficient locally:** Local SQLite (`morrow.db`) has **no RLS** and persists data across multiple accounts on the same device (`signOut()` in `authSession.ts` lines 600–606 intentionally preserves local SQLite rows, isolated by `user_id` in queries).
   - **Risk:**
     - `applyRemoteRowToSqlite` (`syncEngine.ts` lines 408–635) does **not** verify `row.user_id === userId` (or `row.id === userId` for `profiles`) before executing `INSERT ... ON CONFLICT(id) DO UPDATE`.
     - Notice in `applyRemoteRowToSqlite`, `ON CONFLICT(id) DO UPDATE` updates all data columns **except `user_id`**, meaning if a row ID ever collided or a crafted/stale response contained another `user_id`, local lookup at line 238 would read the wrong user's `version`/`updated_at` or overwrite the row!
     - `profileRepository.ts` lines 34, 111, 185 query `WHERE id = ?` (which is safe because `profiles.id` *is* the user ID, though `applyRemoteRowToSqlite` must still verify `String(row.id) === userId`).

3. **Account-Switch Race Window (`syncEngine.ts` lines 110–312 vs `useAuthAndSync.tsx` lines 163–187):**
   - `executeSyncNow(userId)` checks `sessionData.session.user.id !== userId` once at line 111 **before** outbox push and pull network calls.
   - `useAuthAndSync.tsx` checks `activeUserIdRef.current !== userId` at line 169 **after** `syncEngine.syncNow(userId)` finishes and commits to SQLite!
   - **Race:** If User A signs out and User B signs in (or `signOut()` runs) while `pulledByTable` network requests are in-flight (`lines 209–224`), `executeSyncNow(userA)` does **not** re-check the active session before executing the SQLite write transaction (`lines 226–312`). While SQLite rows would still be tagged `user_id = userA`, an in-flight sync running concurrently with `deleteAccount(userA)` or an account transition could re-insert rows into SQLite after cleanup!

4. **Consistent Ownership Across Synced Entities:**
   - Verified existing entities: `profiles` owns via `id`; `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata` all own via `user_id`.
   - New Work Memory entities (`memory_sources`, `memory_items`, `memory_relations`, `ai_artifacts`) all own via `user_id`.
   - **Feasibility of explicit local user scoping:** 100% feasible with zero schema impact.

### 1.2 Required Remediation Plan (Target: `MOR-005`)
1. **Enforce `ownerCol = ?` on all local pull lookups in `syncEngine.ts`:**
   - Line 238: `const ownerCol = table === 'profiles' ? 'id' : 'user_id';` → `WHERE id = ? AND ${ownerCol} = ?`
   - Line 252: `WHERE id = ? AND ${ownerCol} = ?`
   - Line 268: `WHERE id = ? AND user_id = ?`
2. **Validate remote payload ownership before applying (`applyRemoteRowToSqlite`):**
   - Require `expectedUserId: string` parameter in `applyRemoteRowToSqlite(db, table, row, expectedUserId)`.
   - Assert `(table === 'profiles' ? row.id : row.user_id) === expectedUserId`. If mismatched, throw `AppError('PERMISSION_DENIED', ...)` / abort pull without touching SQLite.
   - Add `WHERE ${table}.${ownerCol} = excluded.${ownerCol}` guard to `ON CONFLICT(id) DO UPDATE`.
3. **Re-verify active session / cancellation before committing pull transaction:**
   - Before `db.withTransactionAsync(...)` at line 226, re-check `supabase.auth.getSession()` (or a registered `isSyncStillValid(userId)` callback / cancellation token cleared on `signOut` and `deleteAccount`) so an aborted/post-signout sync never commits stale remote rows.
   - Expose `waitForInFlightSyncs()` or await active sync cancellation inside `authService.deleteAccount(userId)` before deleting SQLite rows.

---

## 2. P0 Finding: `keep_local` Conflict Resolution

### 2.1 Exact Code Evidence

Verified in [`syncEngine.ts`](../../src/infrastructure/sync/syncEngine.ts) lines 359–405:
```ts
      } else {
        const local = JSON.parse(conflict.local_payload_json) as Record<string, unknown>;
        const server = JSON.parse(conflict.server_payload_json) as Record<string, unknown>;
        const bumpedVersion = Math.max(Number(local.version ?? 1), Number(server.version ?? 1)) + 1;
        local.version = bumpedVersion;
        local.updated_at = now;
        await db.runAsync(
          `INSERT INTO sync_outbox (
            id, user_id, entity_type, entity_id, operation, payload_json,
            idempotency_key, attempts, next_retry_at, status, last_error, created_at
          ) VALUES (?, ?, ?, ?, 'upsert', ?, ?, 0, ?, 'pending', NULL, ?);`,
          ...
        );
      }
```

### 2.2 Verified Flaws
1. **Local SQLite row `version` and `updated_at` are NOT updated:**
   - Suppose local SQLite has `version = 1`, server has `version = 2`. `bumpedVersion` becomes `3`, and `v3` is queued in `sync_outbox`, **but local SQLite still has `version = 1`**.
   - Consequences:
     - Subsequent local edit (`activityRepository.updateActivity` checks `existing.version !== expectedVersion`) increments from `1 → 2`, **lower than server's `3`**!
     - On next sync pull, the server echoes back `updated_at` from the `v3` upsert; `classifyRemoteMerge` sees `remoteVersion (3) !== localVersion (1)` and re-applies or conflicts unnecessarily.
2. **Bypasses `enqueueOutboxMutation` coalescing:**
   - The original pending outbox row (`v1`) that triggered the conflict at line 236 may **still be sitting in `sync_outbox`** (`status = 'pending'`)!
   - `resolveConflict('keep_local')` inserts a **second** `sync_outbox` row for the same `(user_id, entity_type, entity_id)`, violating the single-pending-mutation-per-entity invariant! The older `v1` row could be pushed alongside or after `v3`, or fail/conflict unpredictably.
3. **Potentially stale snapshot in `conflict.local_payload_json`:**
   - If the user edited the entity again locally *after* the conflict was recorded and *before* tapping `Keep mine`, `conflict.local_payload_json` holds the older edit, not the latest local SQLite row!
4. **`use_server` lacks ownership check:**
   - Line 369 calls `applyRemoteRowToSqlite(db, conflict.entity_type, remote)` without checking `remoteOwner === userId` or `conflict.user_id === userId`.

### 2.3 Required Invariants & Remediation Plan (Target: `MOR-005`)
1. **Invariant 1 (Fresh Local State + Version Parity):** On `keep_local`:
   - Read the **current** row from SQLite (`SELECT * FROM ${table} WHERE id = ? AND ${ownerCol} = ?`); fall back to `conflict.local_payload_json` only if missing.
   - Compute `bumpedVersion = Math.max(Number(currentLocal.version ?? 1), Number(server.version ?? 1)) + 1` and `now = new Date().toISOString()`.
   - **Update the actual local SQLite entity table** (`UPDATE ${table} SET version = ?, updated_at = ? WHERE id = ? AND ${ownerCol} = ?`) inside the same transaction!
2. **Invariant 2 (Single Coalesced Outbox Entry):**
   - Call `enqueueOutboxMutation(db, { userId, entityType: conflict.entity_type, entityId: conflict.entity_id, operation: currentLocal.deleted_at ? 'delete' : 'upsert', payload: updatedLocal })` instead of raw `INSERT INTO sync_outbox`.
   - Also delete any `dead_letter` outbox rows for that entity if resolving via `use_server` or `keep_local`.
3. **Invariant 3 (Ownership & Conflict Row Scoping):**
   - Verify `conflict.user_id === userId` at the start of `resolveConflict`.
   - Verify remote owner equals `userId` in `use_server`.
4. **Required Regression Tests:**
   - `keep_local` updates local SQLite `version` to `max(local, server) + 1`, produces **exactly 1** pending outbox row (no duplicate outbox rows), pushes `bumpedVersion` on next `syncNow`, and subsequent `syncNow` sees `skip_identical` / `0` conflicts.
   - Editing an entity *after* conflict detection and then choosing `Keep mine` pushes the latest local edit, not the stale conflict snapshot.
   - `resolveConflict` rejects cross-user conflict objects.

---

## 3. P1 Finding: Dead-Letter Outbox Recovery

### 3.1 Exact Code Evidence
- [`syncPolicy.ts`](../../src/domain/services/syncPolicy.ts) line 13: `MAX_OUTBOX_ATTEMPTS = 8`.
- [`syncEngine.ts`](../../src/infrastructure/sync/syncEngine.ts) lines 154–168: Non-transport errors increment `attempts`; when `nextAttempts >= 8`, `status` is set to `'dead_letter'` with `last_error = error.message`.
- [`notesAndReportsRepository.ts`](../../src/infrastructure/sqlite/repositories/notesAndReportsRepository.ts) lines 516–523:
  ```sql
  SELECT COUNT(*) AS cnt FROM sync_outbox WHERE user_id = ? AND status IN ('pending', 'processing');
  ```
  → Dead-letter items are **invisible** to `pendingOutboxCount`, `SyncIndicator`, and `ProfileSettingsScreen`.
- [`outboxHelper.ts`](../../src/infrastructure/sqlite/repositories/outboxHelper.ts) lines 22–25:
  - `enqueueOutboxMutation` only coalesces `status = 'pending'`. If an entity has a `'dead_letter'` row and the user edits it again, a new `'pending'` row is inserted while the old `'dead_letter'` row remains stuck forever!

### 3.2 Dead-Letter Recovery Specification (Design Lock — Do Not Implement in Phase 0.5)
1. **Visibility & Diagnostics:**
   - Add `searchAndSyncRepository.getDeadLetterCount(userId)` and `listDeadLetterItems(userId)` (returning `id`, `entity_type`, `entity_id`, `operation`, `attempts`, `last_error`, `created_at` — never raw secrets).
   - Surface in `ProfileSettingsScreen` (`app/settings/index.tsx`) under **Sync & Data** when `deadLetterCount > 0` (matching the existing `Sync Conflicts` section pattern), and reflect attention state in `SyncIndicator` (e.g., `Sync issue · N` or reuse warning badge).
2. **Retry Policy (Automatic vs. Manual):**
   - Automatic retries stay capped at `MAX_OUTBOX_ATTEMPTS = 8` with exponential backoff up to `300s` (`calculateBackoffSeconds`).
   - **Permanent vs. Transient Error Classification:** Classify PostgreSQL/PostgREST `4xx` constraint/RLS/schema errors (e.g., `23505`, `23503`, `23514`, `42501`, HTTP `400/401/403/422`) clearly in `last_error` so users aren't stuck in silent retry loops.
   - **Manual Retry (`retryDeadLetterItem` / `retryAllDeadLetters`):** Resets `attempts = 0`, `status = 'pending'`, `next_retry_at = now`, `last_error = NULL`, generates a fresh `idempotency_key`, and immediately triggers `syncNow(userId)`. Also, when `enqueueOutboxMutation` runs for an entity that has a `'dead_letter'` row, supersede/delete the stale `'dead_letter'` row in the same transaction so newer user edits cleanly replace the failed payload.
3. **Safe Discard Behavior:**
   - Discarding a dead-letter outbox row (`discardDeadLetterItem`) is **never automatic** — requires explicit user confirmation dialog warning: *"This change failed to sync (`<last_error>`). Discarding stops sync retries; your local copy remains on this device until overwritten by server updates."*
   - Offer **Export JSON first** (`exportAndShareUserData`) right beside Discard so users never lose local work before clearing a stuck outbox entry.
