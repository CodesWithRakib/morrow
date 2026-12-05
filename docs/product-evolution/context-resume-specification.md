# Context Resume Specification

## 1. Purpose

**Context Resume** answers the single highest-value question for a solo developer or freelancer returning to a project after hours, days, or weeks away:

> *"Where did I leave off, what is blocking me, what did I already decide, and what should I do next?"*

**Core Guarantee:** Basic Context Resume is **100% deterministic**, runs synchronously or from local SQLite queries in `< 10ms` offline, and **requires zero AI**.

---

## 2. Context Resume Output Contract

`src/domain/services/contextResume.ts` computes a `ContextResumeData` object for a given `projectId` (or cross-project "Active Focus" view on `Today`):

```ts
export interface ContextResumeData {
  projectId: string;
  generatedAt: string;
  lastCompletedWork: {
    activity: Activity;
    totalDurationSeconds: number;
    linkedMemoryCount: number;
  } | null;
  lastSession: {
    session: TimeSession;
    activityTitle: string;
    isOngoing: boolean;
  } | null;
  unresolvedBlockers: ContextResumeMemoryEntry[];
  recentDecisions: ContextResumeMemoryEntry[];
  pendingNextSteps: ContextResumeMemoryEntry[];
  relevantResources: ContextResumeMemoryEntry[];
  staleness: {
    hasUnresolvedConflicts: boolean;
    unresolvedConflictCount: number;
    hasStaleBlockers: boolean;       // active blocker older than 7 days
    hasStaleNextSteps: boolean;      // pending next step older than 14 days
    daysSinceLastWork: number | null;
    isDormantProject: boolean;       // >= 14 days since last activity or memory
  };
  isEmpty: boolean;
}
```

---

## 3. Deterministic Retrieval & Sorting Rules

All queries MUST filter `user_id = :userId` and `deleted_at IS NULL`, and for `memory_items` MUST filter `review_status = 'approved'`.

### 3.1 Last Completed Work
- **Eligible records:** `activities` where `project_id = :projectId`, `status = 'completed'`, `deleted_at IS NULL`.
- **Sorting (descending):**
  1. `activity_date DESC` (local `YYYY-MM-DD`, ensures backdated work on a later calendar day takes precedence over older calendar days)
  2. `created_at DESC` (UTC ISO-8601)
  3. `updated_at DESC`
  4. `id ASC` (deterministic tie-breaker)
- **Limit:** `1`.
- **Duration calculation:** Computed via `calculateNonOverlappingTrackedSeconds(sessionsForActivity)` where `session.deleted_at IS NULL AND session.status = 'completed'`.
- **Fallback / Empty state:** If no `completed` activity exists, check if an `in_progress` activity exists and surface `"In progress: <title>"` separately via `lastSession` or display `"No completed work recorded yet"` without inventing progress.

### 3.2 Last Session
- **Eligible records:** `time_sessions` joined to `activities` (`a.project_id = :projectId AND a.deleted_at IS NULL`), where `ts.deleted_at IS NULL` and `ts.status IN ('running', 'paused', 'completed')`. (`'discarded'` sessions are always excluded.)
- **Sorting (descending):**
  1. Active priority: `CASE WHEN ts.status IN ('running', 'paused') THEN 0 ELSE 1 END ASC` (an active or paused timer on this project always surfaces first)
  2. `COALESCE(ts.ended_at, ts.started_at, ts.created_at) DESC` (handles duration-only manual sessions where `started_at` and `ended_at` are `NULL`)
  3. `ts.created_at DESC`
  4. `ts.id ASC`
- **Limit:** `1`.
- **Empty state:** If no non-discarded `time_sessions` exist for the project, `lastSession` is `null` (UI displays *"No timed or manual sessions recorded yet"* — e.g., when only quick notes or memories exist).

### 3.3 Unresolved Blockers
- **Eligible records:** `memory_items` where `project_id = :projectId`, `kind = 'blocker'`, `status = 'active'`, `review_status = 'approved'`, `deleted_at IS NULL`.
- **Sorting:**
  1. Importance rank: `high` (0) → `normal` (1) → `low` (2)
  2. `occurred_at DESC`
  3. `created_at DESC`
  4. `id ASC`
- **Limit:** Top `5` shown in Context Resume (with `"View all N blockers"` link to the Blockers section if `total > 5`).
- **Empty state:** `"No unresolved blockers."`

### 3.4 Recent Decisions
- **Eligible records:** `memory_items` where `project_id = :projectId`, `kind = 'decision'`, `status = 'active'`, `review_status = 'approved'`, `deleted_at IS NULL`.
  - *Note:* Archived or superseded decisions (`status = 'archived'` or target of an active `supersedes` edge in `memory_relations`) are excluded from Context Resume (they remain visible in the Decisions history tab).
- **Sorting:**
  1. `occurred_at DESC`
  2. `created_at DESC`
  3. `id ASC`
- **Limit:** Top `3` (or `5` in expanded view).
- **Empty state:** `"No decisions recorded yet."`

### 3.5 Pending Next Steps
- **Eligible records:** `memory_items` where `project_id = :projectId`, `kind = 'next_step'`, `status = 'active'`, `review_status = 'approved'`, `deleted_at IS NULL`.
- **Sorting:**
  1. Importance rank: `high` (0) → `normal` (1) → `low` (2)
  2. `occurred_at DESC` (most recently captured continuation hook first)
  3. `created_at DESC`
  4. `id ASC`
- **Limit:** Top `5` in Context Resume (with count overflow link to Next Steps section).
- **Empty state:** `"No pending next steps captured."`

### 3.6 Relevant Resources
- **Eligible records:** `memory_items` where `project_id = :projectId`, `kind = 'resource'`, `status = 'active'`, `review_status = 'approved'`, `deleted_at IS NULL`.
- **Deterministic Relevance Ranking (Score + Recency):**
  Because "relevant" without AI must remain 100% deterministic and explainable:
  1. **Context-linked boost (`+2`):** Resource has an active `memory_relations` edge (`evidences`, `relates_to`) to an unresolved blocker, pending next step, or recent decision in Context Resume, OR shares `activity_id` with `lastCompletedWork` / `lastSession`.
  2. **Importance boost (`+1`):** `importance = 'high'`.
  3. **Recency tie-breaker:** `occurred_at DESC`, `created_at DESC`, `id ASC`.
- **Limit:** Top `4`.
- **Empty state:** `"No resources or links attached yet."`

---

## 4. Edge-Case Behavior Specification

### 4.1 Stale Data & Dormancy Behavior
- **Age thresholds (pure date math against `nowIso`):**
  - `hasStaleBlockers = true` if any active blocker has `(nowMs - Date.parse(occurred_at)) >= 7 * 86400_000` (7+ days open). UI renders a subtle `"Open 7d+"` indicator.
  - `hasStaleNextSteps = true` if any pending next step has `(nowMs - Date.parse(occurred_at)) >= 14 * 86400_000` (14+ days pending). UI invites the user to complete or archive stale hooks.
  - `isDormantProject = true` if `daysSinceLastWork >= 14`. Context Resume remains fully visible (never auto-archived) with a calm *"Last worked on N days ago"* header.
- **Sync staleness / cache invalidation:**
  - Whenever `syncEngine.syncNow()` pulls changes for `projects`, `activities`, `time_sessions`, `memory_items`, or `memory_relations`, `AuthAndSyncProvider.invalidateForEntities` invalidates `['projectBrain', projectId]` and `['contextResume']` so Context Resume recomputes immediately from SQLite.

### 4.2 Empty States
- **Brand-new project (`isEmpty = true`):** No activities, no sessions, and no approved memories. Renders a compact editorial prompt: *"No work memory for this project yet — capture a note, decision, or start a timer to build context."*
- **Partial data:** Only sections with records (or actionable empty prompts for Blockers / Next Steps) render prominently; empty sections collapse cleanly to a single quiet line so the user never faces 6 empty boxes.

### 4.3 Deleted & Unapproved Records
- **Soft-deleted records (`deleted_at IS NOT NULL`):** Strictly excluded from all 6 Context Resume buckets. If `lastCompletedWork`'s parent `activity` is soft-deleted, Context Resume immediately falls back to the next most recent non-deleted completed activity.
- **Soft-deleted parent activity on a `memory_item`:** If an activity is soft-deleted, `activityRepository.softDelete()` leaves standalone memories intact only if unlinked, OR if the user chooses "Delete activity only" vs "Delete activity & its memories" (default: preserve memories by `ON DELETE SET NULL` or explicit user choice — see `work-memory-domain-model.md`). Any non-deleted `memory_item` remains visible in Project Brain.
- **Draft memories (`review_status = 'draft'` or `'rejected'`):** Never shown inside authoritative Context Resume sections. Instead, if `draftMemoriesCount > 0`, a subtle *"N drafts awaiting review"* pill appears so unreviewed AI/voice extractions cannot pollute project truth.

### 4.4 Conflicting Records (`sync_conflicts`)
- If `sync_conflicts` contains unresolved rows (`resolved_at IS NULL`) for the project or any of its `activities`, `time_sessions`, `memory_items`, or `memory_relations`:
  - `staleness.hasUnresolvedConflicts = true` and `unresolvedConflictCount = N`.
  - Context Resume continues rendering the currently stored local SQLite state deterministically (never crashes or hides data), AND displays a clear warning pill: *"Sync conflict on N item(s) — tap to review in Settings"* so the user knows another device may have newer edits.

---

## 5. Cross-Project "Resume Today" Integration

On `TodayScreen` (`app/(tabs)/today.tsx`), a compact **"Pick Up Where You Left Off"** strip can deterministically select the most recently active `active` project (ordered by latest `occurred_at` / `activity_date` across `activities` and `memory_items`), showing its top 1 `pendingNextStep` and top 1 `unresolvedBlocker` with a deep link straight to `/project/[id]`.
