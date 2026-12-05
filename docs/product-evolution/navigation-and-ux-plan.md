# Navigation and UX Plan

## 1. Design Continuity & Restraint

Morrow already has a cohesive, accessible **Warm Editorial + Premium Minimalism** design system (`src/design-system/`):
- **Palette:** Light `#F5F4EF` canvas / `#FFFFFF` surface / `#626850` olive / `#B8795C` clay; Dark `#191A17` canvas / `#22231F` surface / `#A7AD8B` olive / `#D19A7B` clay.
- **Typography:** Geist (`400/500/600/700`) with `TABULAR_NUMS_STYLE`.
- **Layout:** `FloatingDock` (`maxWidth: 460`, 4 tabs + centered `+` capture button, `MiniTimerBar` in `topSlot`) and `ScreenContainer` (`maxWidth: 600`).

**Guideline:** Preserve the 4-tab + Persistent Quick Capture `FloatingDock` structure and all reusable primitives (`PrimaryButton`, `SecondaryButton`, `IconButton`, `FilterChip`, `TextField`, `TextArea`, `BottomSheet`, `ActivityRow`, `ProjectRow`, `ReportSection`, `EmptyState`, `ErrorState`, `ConfirmDialog`, `ToastHost`). Do **not** redesign the visual system or bloat screens with nested cards.

---

## 2. Target Navigation Structure (4 Tabs + Persistent Capture)

| Dock Slot | New Label | Route | Primary Role |
|---|---|---|---|
| **Tab 1** | **Today** | `/(tabs)/today` | Daily work home: greeting, daily tracked total & goal bar, active timer banner, **"Resume Focus"** (compact deterministic Context Resume hook for most recent active project), Daily Reflection link, and Today's Timeline (activities + standalone memories created today). |
| **Tab 2** | **Memory** | `/(tabs)/memory` *(evolved from `journal.tsx`)* | Unified searchable personal work memory stream across **Activities**, **Memory Items** (`note`, `decision`, `blocker`, `learning`, `next_step`, `resource`), and **Reflections**, with kind/project/status filter chips, **Drafts Awaiting Review** banner (if any), Calendar shortcut (`/journal/calendar`), and **Ask Morrow** entry point (`/search` or inline modal). |
| **Center `+`** | **Quick Capture** | Global `CaptureSheet` | Persistent capture available across all tabs: Quick Note / Work Memory (`note`, `decision`, `blocker`, `learning`, `next_step`, `resource`), Start Timer, Manual Log, Voice Memo trigger, and optional "Organize with AI". |
| **Tab 3** | **Projects** | `/(tabs)/projects` | Project library (`Active` / `Archived`), showing each project's tracked time, activity count, and **open blocker / pending next step indicators**. Tapping opens **Project Brain** (`/project/[id]`). |
| **Tab 4** | **Insights** | `/(tabs)/insights` *(evolved from `reports.tsx`)* | Deterministic analytics (`This week`, `Last week`, `Last 30 days`), Daily/Weekly reports, Report Editor, Saved Reports archive, and memory-enriched project summaries (e.g., decisions & resolved blockers in period reports). |

---

## 3. Complete Screen-by-Screen Disposition Map (All 24 Existing Screens)

| Existing Route | Action | Target / Evolution Plan |
|---|---|---|
| `app/index.tsx` | **Reuse** | Keep auth/onboarding gate; final redirect goes to `/(tabs)/today`. |
| `app/(onboarding)/welcome.tsx` | **Reuse + Minor Copy** | Update hero subtitle subtly to reflect Work Memory + Project Brain (*"Capture work, remember decisions & blockers, and resume projects effortlessly."*). |
| `app/(onboarding)/preferences.tsx` | **Reuse** | Keep work type, working style, daily target, and reminder toggle untouched. |
| `app/(onboarding)/first-project.tsx` | **Reuse** | Keep optional first project creation. |
| `app/(auth)/auth.tsx` | **Reuse** | Preserve email/password, OAuth gate, and Local Workspace mode. |
| `app/(auth)/forgot-password.tsx` | **Reuse** | Unchanged. |
| `app/auth/callback.tsx` | **Reuse** | Unchanged. |
| `app/auth/reset.tsx` | **Reuse** | Unchanged. |
| `app/(tabs)/_layout.tsx` | **Rename Tabs** | Update `FloatingDock` tab keys/labels from `journal` → `memory` and `reports` → `insights` (keeping file aliases/redirects or clean route rename + updating `ROUTE_TO_TAB`). |
| `app/(tabs)/today.tsx` | **Enhance** | Add compact deterministic **"Where you left off"** strip (latest project's top next step / open blocker) and show memory badges on `ActivityRow` items. |
| `app/(tabs)/journal.tsx` | **Rename & Evolve → `memory.tsx`** | Merge chronological activities + `memory_items` into unified timeline; add kind filter chips (`All`, `Decisions`, `Blockers`, `Learnings`, `Next Steps`, `Resources`), `Pending Review` drafts pill, and `Ask Morrow` trigger. *(Keep `/journal/calendar` accessible from header.)* |
| `app/(tabs)/projects.tsx` | **Enhance** | Add subtle open-blocker / next-step count indicator on `ProjectRow` without increasing row bloat. |
| `app/(tabs)/reports.tsx` | **Rename & Evolve → `insights.tsx`** | Keep deterministic period charts, Daily/Weekly shortcuts, Report Editor, and Saved Reports. Enrich generated report text with decisions/blockers/next steps recorded during the window. |
| `app/project/[id].tsx` | **Evolve → Project Brain** | Add **Context Resume** block at top + horizontal section switcher (`Resume`, `Timeline`, `Decisions`, `Blockers`, `Next Steps`, `Learnings`, `Resources`) + inline `+ Add Memory` + optional `AI Brief` card. |
| `app/project/form.tsx` | **Reuse** | Unchanged. |
| `app/activity/[id].tsx` | **Enhance** | Add **"Work Memories"** section below Notes/Sessions showing all linked `memory_items` (`0..N`) for this activity + `+ Add Decision / Blocker / Learning / Next Step` action. |
| `app/activity/edit/[id].tsx` | **Reuse** | Unchanged (linked memories are managed from Activity Detail or Memory Detail). |
| `app/activity/manual.tsx` | **Enhance (Minor)** | Optional collapsible *"Add a decision, blocker, or next step"* quick input on manual entry without slowing down time logging. |
| `app/timer/index.tsx` | **Enhance** | Add *"Add memory to this session"* button while running/paused, and show post-stop optional **Session Wrap-Up** sheet on `Stop & Save`. |
| `app/journal/calendar.tsx` | **Reuse** | Preserve calendar grid; optionally include days with standalone `memory_items` in dot counts (`getMonthActivityCounts` or `getMonthWorkCounts`). |
| `app/reflection/[date].tsx` | **Enhance (Optional)** | Add subtle *"Promote to Memory"* action on `needs_attention` / `general_note` lines so reflection insights can become project blockers or next steps without duplicating data. |
| `app/reports/daily.tsx` | **Enhance** | Optionally include Decisions & Unresolved Blockers recorded on that date below Completed Work. |
| `app/reports/weekly.tsx` | **Enhance** | Optionally include Decisions Made & Open Blockers summary section in weekly report. |
| `app/reports/editor.tsx` | **Reuse** | Unchanged. |
| `app/search/index.tsx` | **Enhance** | Add `Memories` scope tab (matching `memory_items` via FTS5/keyword) + optional **"Ask Morrow"** mode toggle when signed in and AI is enabled. |
| `app/settings/index.tsx` | **Enhance** | Add **AI & Capture Preferences** row (`app/settings/ai.tsx` or inline section: enable/disable Hybrid AI, view daily AI usage, manage future GitHub connection) + dead-letter outbox retry action if `deadLetterCount > 0`. |
| `app/settings/appearance.tsx` | **Reuse** | Unchanged. |
| `app/settings/notifications.tsx` | **Reuse** | Unchanged. |

### New Supporting Stack Screens (Minimal Set)
Only **3 small stack routes** are needed beyond the existing 24 screens:
1. `app/memory/[id].tsx` — Memory Item detail, edit, status toggle (resolve blocker / complete next step), and link/relation viewer (`resolves`, `evidences`, `supersedes`, `follows_up`).
2. `app/memory/review.tsx` — Review queue for `review_status = 'draft'` items (from Voice Transcription, Smart Capture, or future GitHub Import).
3. `app/settings/ai.tsx` — Optional Hybrid AI & Capture settings (AI opt-in toggle, privacy notice, daily quota status, future connected integrations).

*(Note: Voice capture and Smart Capture draft review can live inside `CaptureSheet` or a dedicated modal/sheet to keep navigation shallow.)*

---

## 4. UX Guardrails

1. **Zero Friction Default:** Tapping `+` → typing text → tapping `Save` must remain 1-tap offline capture (< 2 seconds). Memory kind defaults to `note` (or `activity` quick note) and never forces extra dropdowns.
2. **Visual Consistency:** Memory kind badges use existing semantic tokens (`colors.danger` / `colors.warning` for open blockers, `colors.primaryOlive` for decisions/next steps, `colors.info` for resources, `colors.clayAccent` for learnings) on `colors.secondarySurface` pills — avoiding heavy shadows or harsh borders.
3. **Accessibility:** Maintain `TOUCH_TARGET.minHeight` (`48px`), `accessibilityRole`, `accessibilityLabel`, `accessibilityState`, and `useReducedMotionPreference` across all new chips, sheets, and review queues.
