# 05 — Data Flow Architecture: Morrow

## 1. Write Path (Capture / Edit / Reflection / Timer)

```text
[User Action in UI]
        |
        v
[Zod Schema Validation] ---> (Invalid: inline field error, zero DB write)
        | (Valid)
        v
[Domain Service] (e.g. TimerEngine / OverlapCheck / ProjectRules)
        |
        v
[SQLite Transaction]
   |-- 1. Insert/Update primary table (activities / time_sessions / etc.)
   |-- 2. Insert into sync_outbox (with UUID idempotency_key)
        |
        v
[TanStack Query Cache Invalidation] ---> Immediate optimistic-free UI refresh (<16ms)
        |
        v (Async, non-blocking)
[Sync Worker (if online & authenticated)]
   |-- Push outbox batch in dependency order
   |-- Mark outbox row complete on 2xx or queue backoff on transient error
```

---

## 2. Read Path (Today / Journal / Calendar / Reports / Search)

1. React components call feature hooks (`useTodayData`, `useJournalTimeline`, `useDailyReport`, etc.).
2. Hooks invoke `useQuery` wrapping SQLite repository queries + pure domain aggregators (`mergeIntervals`, `buildDailyReport`).
3. Because SQLite reads are sub-10ms locally, screens render immediately without waiting for network round-trips.
4. On foreground resume or pull-to-refresh, `syncEngine.syncNow()` pulls remote updates newer than `last_sync_at`, applies non-conflicting updates into SQLite, and invalidates affected Query keys.

---

## 3. Dependency Ordering During Sync Push

Foreign key integrity requires outbox mutations to push in strict topological order:
1. `profiles`
2. `projects`
3. `activities`
4. `time_sessions`
5. `daily_notes`
6. `saved_reports`
7. `reminders`

Deletions or updates follow the same deterministic ordering (or delete children before parents when hard-deleting; soft-deletes via `deleted_at` never violate FK constraints!).
