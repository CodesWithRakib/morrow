# 09 — Deterministic Report Generation Architecture: Morrow

## 1. Core Guarantees

1. **Zero Fabrication:** Every line item, duration, active day count, and reflection excerpt comes strictly from persisted user records (`activities`, `time_sessions`, `projects`, `daily_notes`).
2. **No Double Counting:** Overlapping timestamped intervals within a report window are merged using an interval-union algorithm (`mergeTimeIntervals`) before summing total tracked seconds.
3. **Honest Missing Data:** If no records exist for a period or previous comparison window, the report displays `"No recorded activity"` or `"No prior period data"`—never synthetic averages or `0%` misleading comparisons.
4. **Immutable Baseline:** When saved or opened in `ReportEditor` (`S20`), `generated_content` is preserved separately from `edited_content` so users can reset or audit what Morrow originally generated.

---

## 2. Duration Calculation Rules (Interval Union)

For a set of completed `TimeSession` rows belonging to a period or project:
1. **Timestamped sessions** (`started_at != null && ended_at != null`):
   - Clamped to the query window if spanning boundaries.
   - If `accumulated_paused_seconds > 0`, note that total active session seconds equal `duration_seconds`; when merging overlapping sessions across *different* activities on a single timeline total, intervals `[start, end]` are sorted by `start` and merged (`mergedEnd = max(mergedEnd, next.end)`), subtracting overlapping spans so simultaneous manual + timer logs never inflate daily totals beyond actual wall-clock time!
   - When computing *per-project* or *per-activity* breakdowns, each activity's own `duration_seconds` is summed accurately, and if overlaps exist between projects, a footnote notes `"Total reflects merged wall-clock time across overlapping sessions"`.
2. **Duration-only manual sessions** (`started_at == null`):
   - Summed directly (`duration_seconds`) alongside merged timestamped intervals.
3. **Source Distinction:** Reports compute `timerSeconds` vs `manualSeconds` so users can see how much time was live-tracked vs manually logged.

---

## 3. Report Formats

- **Daily Report (`buildDailyReport`):**
  - Header: Date (`Saturday, Dec 5, 2026`)
  - Total Tracked Time (+ Timer vs Manual split when both > 0)
  - Project Breakdown (sorted descending by duration; `"Unassigned"` grouped separately if present)
  - Completed Activities (with duration & project tag)
  - In-Progress / Pending Activities
  - Daily Reflection (`Went well`, `Needs attention`, `Notes`) if recorded
- **Weekly Report (`buildWeeklyReport`):**
  - Header: Local week range (`Mon, Nov 30 – Sun, Dec 6, 2026`)
  - Summary KPIs: Total Time, Active Days (`N / 7`), Activity Count, Equivalent Prior-Week Comparison
  - Daily Breakdown (7 days, showing `0m` cleanly on rest days)
  - Project Breakdown
  - Key Highlights (top completed activities by duration/recency)
  - Reflection Summary (days with reflections)
- **Markdown/Plain-Text Renderer (`formatReportAsText`):**
  - Produces crisp, readable Markdown-compatible plain text suitable for Slack, email, Notion, or WhatsApp without noisy formatting.
