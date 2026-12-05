# 06 — Offline-First & Synchronization Architecture: Morrow

## 1. Consistency Model & MVP Scope

Morrow uses **local-first optimistic durability** with a **SQLite Durable Outbox** and **cursor-based incremental pull** against Supabase PostgreSQL.

- **Local Authority:** Every write succeeds locally immediately inside an atomic SQLite transaction (`entity write + outbox enqueue`).
- **Eventual Convergence:** When network connectivity and a valid authenticated session exist, the Sync Worker pushes outbox entries in dependency order and pulls remote delta updates since `last_sync_at`.
- **Intentional Boundary:** Morrow does **not** implement CRDTs or operational transformation for MVP; single-user multi-device edits are protected via optimistic `version` numbers and non-destructive conflict preservation.

---

## 2. Durable Outbox Lifecycle

```text
pending ──(lock & push)──> completed (deleted from outbox)
   │
   └──(network / 5xx error)──> pending (attempts++, next_retry_at = now + min(300s, 2^attempts * 2s + jitter))
   │
   └──(attempts >= 8 or 4xx schema error)──> dead_letter (surfaced in Settings > Sync Status)
```

### Idempotency Protection
- Client generates stable UUIDv4 primary keys locally (`projects.id`, `activities.id`, `time_sessions.id`, etc.).
- Every outbox mutation carries a unique `idempotency_key` and executes an idempotent `UPSERT` (`ON CONFLICT (id) DO UPDATE`) on Supabase. Retrying a timed-out request never creates duplicate activities or sessions.

---

## 3. Soft Delete & Tombstones

- Deleting an activity, session, project (if empty/eligible), or report sets `deleted_at = UTC now()` and bumps `version`.
- Tombstone rows stay in SQLite and PostgreSQL so pulling clients learn about deletions and remove them from active queries without resurrecting old rows.

---

## 4. Conflict Detection & Preservation Strategy

When pulling remote rows modified after `last_sync_at`, or pushing a mutation where the remote row has a newer `version` not yet seen locally:
1. **Safe Auto-Merge Cases:**
   - Local record has **no** pending outbox entry → remote version wins cleanly.
   - Local and remote payloads are semantically identical → bump local metadata cleanly.
2. **Unsafe Collision (Both Local Pending Edit & Remote Newer Edit Exist):**
   - Never silently overwrite user edits!
   - Preserve both local and server snapshots inside `sync_conflicts`, apply the server state to keep sync moving, or pause the conflicting outbox item and surface a clear **Conflict Resolution** badge in `SyncIndicator` / `Settings` letting the user choose **Keep Mine**, **Use Server**, or **Keep Both (Duplicate)**.

---

## 5. Sync Triggers & Indicators

- **Triggers:** Network transition offline→online (`NetInfo`), app foreground resume, post-write debounce (`1500ms`), manual pull-to-refresh.
- **SyncIndicator States:**
  - `Synced` (subtle olive check)
  - `Syncing...` (animated spinner)
  - `Offline · N pending` (calm warning pill)
  - `Local Only` (when Supabase is unconfigured or user signed in offline/local mode)
  - `Conflict (N)` / `Sync Attention Needed` (tappable to inspect)
