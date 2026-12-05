# 08 — Timestamp-Based Timer Engine: Morrow

## 1. Core Design Principle

**Never compute authoritative time by incrementing a JavaScript counter.**

JavaScript intervals (`setInterval`) drift, suspend when Android Doze/background limits activate, and vanish on process kill or device reboot. Instead, `setInterval` is used **only** as a 1Hz UI repaint tick while the screen is mounted. All elapsed calculations derive deterministically from persisted ISO-8601 UTC timestamps in SQLite.

---

## 2. State Machine & Persisted Fields

```text
              start()
[None] ───────────────────> [running]
                               │   ^
                      pause()  │   │  resume()
                               v   │
                             [paused]
                               │
              stop() / discard()
                               v
                   [completed | discarded]
```

### Persisted `TimeSession` Fields
- `started_at`: UTC timestamp when session started.
- `paused_at`: UTC timestamp when currently paused (`null` when running).
- `accumulated_paused_seconds`: Integer sum of all completed pause intervals.
- `ended_at`: UTC timestamp when stopped (`null` while active).
- `duration_seconds`: Final frozen duration (`0` while active, computed on stop).
- `clock_anomaly`: Boolean flag if backward clock shift is detected.

---

## 3. Exact Elapsed Duration Formula

Given current UTC timestamp `nowMs`:

1. If `status === 'completed'` or `'discarded'`:
   `elapsed = duration_seconds`
2. If `status === 'paused'` and `paused_at !== null`:
   `rawElapsed = Math.floor((Date.parse(paused_at) - Date.parse(started_at)) / 1000) - accumulated_paused_seconds`
3. If `status === 'running'`:
   `rawElapsed = Math.floor((nowMs - Date.parse(started_at)) / 1000) - accumulated_paused_seconds`

Result is clamped cleanly: `Math.max(0, rawElapsed)`.

### Pause & Resume Math
- **Pause at `T_pause`:**
  - Verify `status === 'running'`.
  - Set `status = 'paused'`, `paused_at = T_pause`.
- **Resume at `T_resume`:**
  - Verify `status === 'paused'` and `paused_at !== null`.
  - `pauseDelta = Math.max(0, Math.floor((T_resume - paused_at) / 1000))`
  - `accumulated_paused_seconds += pauseDelta`
  - Set `paused_at = null`, `status = 'running'`.
- **Stop at `T_stop`:**
  - Compute final `duration_seconds` using the formula above at `T_stop` (if currently `paused`, `T_stop` freezes at `paused_at` or records `ended_at = T_stop` without counting paused time!).
  - Set `status = 'completed'`, `ended_at = T_stop`, `paused_at = null`.

---

## 4. Edge Cases & Recovery Rules

| Edge Case | Engine Behavior |
|---|---|
| **App killed / device rebooted** | SQLite preserves `started_at`, `paused_at`, `accumulated_paused_seconds`, `status`. On launch, `getActiveTimer()` restores live elapsed value with 0ms lost. |
| **Duplicate start request** | Atomic check queries existing `running`/`paused` session. Throws typed `ACTIVE_TIMER_EXISTS` error and surfaces existing timer to user. |
| **Backward device clock jump** | If `nowMs < Date.parse(started_at)` or `nowMs < Date.parse(paused_at)` or `nowMs < lastKnownTickMs`, engine clamps elapsed to `>= lastValidElapsed` and sets `clock_anomaly = true` so user is informed rather than losing or corrupting data. |
| **Abandoned timer (> 12 hours)** | `isSessionPotentiallyAbandoned(session, now)` returns `true` when running elapsed > `43200s` (12h). UI renders a calm recovery banner on Today & Active Timer Detail allowing user to Stop Now, Adjust End Time, or Keep Running. |
| **Midnight / Day Boundary** | `activity_date` remains the local date when the activity was started (or split manually if user chooses), while `started_at` and `ended_at` stay exact UTC instants. |
