# Project Brain Specification

## 1. Purpose & Design Principle

Every `Project` in Morrow currently opens `ProjectDetailScreen` (`app/project/[id].tsx`), which shows basic metadata, `total_duration_seconds`, `activity_count`, and the latest 15 activities.

**Project Brain** evolves `app/project/[id].tsx` into the central workspace for understanding and resuming any client engagement, product, internal initiative, or learning track.

### Authoritative Records vs. Computed Summaries (Strict Separation)

| Layer | Examples | Persistence Rule |
|---|---|---|
| **Source Records (Authoritative)** | `projects`, `activities`, `time_sessions`, approved `memory_items` (`review_status = 'approved'`), `memory_relations`, `memory_sources` | Stored in SQLite + PostgreSQL. Only modified by explicit user action or explicit user approval of a draft. |
| **Computed Summaries (Derived)** | Tracked duration totals, activity counts, active/resolved blocker counts, Context Resume card, grouped timeline sections | Computed deterministically in memory (`src/domain/services/projectBrain.ts` & `contextResume.ts`) from source records. **Never stored as duplicated authoritative tables.** |
| **Optional AI Artifacts** | Project Intelligence brief (`ai_artifacts` where `artifact_type = 'project_summary'`) | Stored separately in `ai_artifacts`, stamped with `source_snapshot_at` and verified `citations_json`. Marked stale whenever any project source record has `updated_at > source_snapshot_at`. |

---

## 2. Project Brain Sections (All 8 Required)

### Section 1: Overview
- **Source inputs:** `projects` row + non-deleted `activities` + completed `time_sessions` + approved `memory_items` for `project_id`.
- **Computed fields:**
  - `project` metadata (`name`, `description`, `project_type`, `color`, `status`, `archived_at`).
  - `total_duration_seconds` via `calculateNonOverlappingTrackedSeconds(sessions)` (preserving zero double-counting).
  - `activity_count`, `last_activity_date`, `last_memory_at`.
  - Memory health counts: `open_blockers_count`, `pending_next_steps_count`, `decisions_count`, `learnings_count`, `resources_count`.
  - Pending review count: `draft_memories_count` (`review_status = 'draft'`) surfaced as a subtle review banner if `> 0`.
  - Optional AI Brief card (only if user triggers Project Intelligence or has a saved `ai_artifact`; clearly labeled *"AI Summary · Grounded in N sources"* with stale indicator if newer memories exist).
- **Quick actions:** `Capture to Project` (opens `CaptureSheet` pre-bound to `project_id`), `Log Time` (`/activity/manual?prefillProjectId=...`), `Insights` (`/(tabs)/reports` or renamed `/(tabs)/insights?projectId=...`).

### Section 2: Work Timeline
- **Purpose:** Unified chronological stream of what happened in the project.
- **Source inputs:**
  - `activities` (`where project_id = :id AND deleted_at IS NULL`) hydrated with `sessions` and linked `memory_items` count/badges.
  - Standalone `memory_items` (`where project_id = :id AND activity_id IS NULL AND deleted_at IS NULL AND review_status = 'approved'`).
- **Grouping & Ordering:**
  - Grouped by local date (`activity_date` / `memory_date`) descending.
  - Within each date, ordered by `occurred_at` / `created_at` descending (tie-break `id ASC`).
  - Each activity row displays attached memory kind pills (e.g., `1 Decision`, `1 Blocker`) and taps through to `/activity/[id]`, where all child memories can be viewed or added.
- **Pagination:** Default page size 25 items per load (`Load earlier` button), avoiding loading thousands of rows into memory at once.

### Section 3: Decisions
- **Source inputs:** `memory_items` where `project_id = :id AND kind = 'decision' AND deleted_at IS NULL AND review_status = 'approved'`.
- **Ordering:** `status = 'active'` first (unless filtered to Archived/All), then `occurred_at DESC, created_at DESC, id ASC`.
- **Display & Relations:**
  - Shows decision `title`, `body` (rationale), `memory_date`, linked `activity` title (if `activity_id` set), and `memory_relations` chips (`supersedes`, `resolves`, `evidences`).
  - Supports inline actions: `Add Decision`, `Link Evidence/Resource`, `Mark Superseded` (creates new decision + `supersedes` edge and archives old decision without deleting history).

### Section 4: Blockers
- **Source inputs:** `memory_items` where `project_id = :id AND kind = 'blocker' AND deleted_at IS NULL AND review_status = 'approved'`.
- **Sub-groups:**
  - **Open Blockers (`status = 'active'`):** Sorted by `importance` (`high` → `normal` → `low`), then `occurred_at DESC`.
  - **Resolved Blockers (`status = 'resolved'`):** Collapsed/secondary section sorted by `resolved_at DESC, updated_at DESC`.
- **Actions:**
  - One-tap **Resolve** (sets `status = 'resolved'`, `resolved_at = now`, optional resolution note or `resolves` relation to a decision/note).
  - **Add Next Step** from blocker (creates `next_step` with `follows_up` relation).

### Section 5: Learnings
- **Source inputs:** `memory_items` where `project_id = :id AND kind = 'learning' AND deleted_at IS NULL AND review_status = 'approved'`.
- **Ordering:** `occurred_at DESC, created_at DESC, id ASC`.
- **Display:** Scannable list showing `title`, `body`, `tags_json`, `memory_date`, and linked `activity` or `resource` if any.

### Section 6: Next Steps
- **Source inputs:** `memory_items` where `project_id = :id AND kind = 'next_step' AND deleted_at IS NULL AND review_status = 'approved'`.
- **Sub-groups:**
  - **Pending (`status = 'active'`):** Sorted by `importance` (`high` → `normal` → `low`), then `occurred_at DESC` (most recently captured continuation hook on top).
  - **Completed (`status = 'completed'`):** Collapsed history sorted by `resolved_at DESC`.
- **Actions:**
  - One-tap **Complete** (sets `status = 'completed'`, `resolved_at = now`).
  - **Start Timer from Next Step:** Launches `timerRepository.startNewTimer()` using the next step's title and `project_id`, linking the resulting session/activity back so momentum is frictionless.

### Section 7: Resources
- **Source inputs:** `memory_items` where `project_id = :id AND kind = 'resource' AND deleted_at IS NULL AND review_status = 'approved'`, plus any `memory_sources` with `source_url IS NOT NULL` attached to project memories.
- **Ordering:** `occurred_at DESC, created_at DESC`.
- **Display:** Title, normalized domain/type label (e.g., `github.com`, `docs`, `local ref`), `resource_url` (copyable / openable via `Linking.openURL` after `http(s)://` scheme check), optional `body` note, and linked memory/activity badges.

### Section 8: Context Resume
- **Placement:** Pinned immediately below the Overview header on `ProjectDetailScreen` (collapsible or compact editorial block) and accessible across projects from `Today` ("Resume where you left off").
- **Behavior:** Strictly governed by [`context-resume-specification.md`](./context-resume-specification.md). Works 100% offline with zero AI.

---

## 3. UI Organization Strategy (Preserving Minimalism)

To keep `ProjectDetailScreen` calm and scannable on mobile screens (avoiding 8 giant stacked sections causing endless scrolling):
- **Header + Context Resume + Overview Strip** sit at the top of the screen.
- Below Context Resume, a clean horizontal **Section Switcher (`FilterChip` bar)** switches the main body cleanly between:
  - `Resume` (default landing view: Context Resume + latest 5 timeline items + open blockers & next steps)
  - `Timeline`
  - `Decisions`
  - `Blockers` (with count badge if `> 0`)
  - `Next Steps` (with count badge if `> 0`)
  - `Learnings`
  - `Resources`
- All 8 required sections remain one tap away, with zero nested card-on-card clutter and reusing existing `FilterChip`, `SectionHeading`, `StatDisplay`, `ActivityRow`, `EmptyState`, and `ReportSection` primitives.

---

## 4. Pure Domain Assembly Interface

`src/domain/services/projectBrain.ts` exposes a pure, framework-free builder:

```ts
export interface ProjectBrainInput {
  project: Project;
  activities: Activity[];
  sessions: TimeSession[];
  memories: MemoryItem[];
  relations: MemoryRelation[];
  sources: MemorySource[];
  aiArtifacts: AiArtifact[];
  nowIso: string;
}

export interface ProjectBrainViewModel {
  overview: ProjectBrainOverview;
  contextResume: ContextResumeData;
  timeline: ProjectTimelineGroup[];
  decisions: MemoryItemWithRelations[];
  openBlockers: MemoryItemWithRelations[];
  resolvedBlockers: MemoryItemWithRelations[];
  learnings: MemoryItemWithRelations[];
  pendingNextSteps: MemoryItemWithRelations[];
  completedNextSteps: MemoryItemWithRelations[];
  resources: MemoryItemWithRelations[];
  draftMemoriesCount: number;
  latestAiBrief: { artifact: AiArtifact; isStale: boolean } | null;
}
```

Because `buildProjectBrain(input)` is a pure function in `src/domain/services/`, every sorting rule, non-overlapping duration total, relation join, staleness check, and Context Resume rule is 100% unit-testable in Jest without SQLite or React Native rendering overhead.
