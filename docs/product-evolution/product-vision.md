# Morrow — Product Vision & Evolution Blueprint

**Tagline:** *Your work, remembered.*  
**Phase:** Phase 0 — Foundation Blueprint (Planning & Architecture Only)  
**Target Audience:** Solo developers, freelancers, and independent professionals (primary)

---

## 1. Strategic Mission

Morrow currently succeeds as an **offline-first personal work log and deterministic time-tracking ledger**: users capture work moments (`activities`), run timestamp-safe timers or manual logs (`time_sessions`), write daily reflections (`daily_notes`), organize work by `projects`, and generate honest deterministic reports (`saved_reports`).

The evolution mission is to transform Morrow from a **chronological work log** into a **Personal Work Memory System**:

> **From:** *"What did I work on and for how long?"*  
> **To:** *"What did I decide, what is blocking me, what did I learn, what comes next, and where did I leave off — across every project I own?"*

Solo developers and freelancers rarely fail because they forgot how many hours they worked on Tuesday. They lose momentum because **context evaporates between sessions, clients, and weeks**:
- Why did we choose Postgres RLS over an edge proxy three weeks ago?
- What API edge case is still blocking the client checkout refactor?
- What was the exact next step I planned before switching to an urgent bug?
- Where is the PR, invoice doc, or reproduction link for that decision?

Morrow solves this without turning into a heavy project-management backlog, a team kanban board, or an ungrounded AI chatbot.

---

## 2. Final Product Decisions (Locked)

| Decision Area | Locked Choice | Architectural Consequence |
|---|---|---|
| **Target Audience** | Solo developers and freelancers first | Single-user (`user_id`) isolation, multi-project context switching, client vs. product project framing, portable exports. No team collaboration, permissions, or workspace sharing complexity in this evolution. |
| **AI Strategy** | Hybrid — manual control combined with optional AI intelligence | All core workflows (capture, Project Brain, Context Resume, search, reporting) must function 100% deterministically offline without AI. AI is an optional application service with explicit approval gates and source citations. |
| **Capture Strategy** | Manual + user-authorized automatic capture | Instant manual capture (`CaptureSheet`, timer stop prompts, Project Brain inline capture) paired with strictly user-authorized capture (voice transcription review, link/doc attachment, future opt-in GitHub import). Zero silent background monitoring. |
| **First Priority** | Work Memory + Project Brain | Deliver structured `memory_items`, `memory_relations`, `memory_sources`, deterministic Context Resume, and Project Brain views before optional AI intelligence layers. |
| **Technical Foundation** | Preserve existing Expo / React Native, TypeScript, SQLite, Supabase, auth, and offline-first foundation | Extend `src/domain/`, `src/infrastructure/sqlite/`, `src/infrastructure/sync/`, `supabase/migrations/`, and `src/design-system/` additively. Zero rewrites, zero destructive data resets. |

---

## 3. Product Pillars

### Pillar 1: Structured Work Memory (Beyond Flat Notes)
Work is not just a title and a duration. A single work session or activity can yield multiple durable memory artifacts:
- **Work Notes** — factual context and observations.
- **Decisions** — architectural, product, or client choices and their rationale.
- **Blockers** — unresolved impediments, external dependencies, or bugs waiting on action.
- **Learnings** — technical discoveries, debugging insights, or process lessons.
- **Next Steps** — concrete continuation hooks for the next session (not a bloated GTD task manager).
- **Resources & Evidence** — links, PRs, docs, screenshots/attachments metadata, or proof of work.

### Pillar 2: Project Brain & Instant Context Resume
Every `Project` becomes a living **Project Brain** composed of:
1. Overview (stats derived from `activities` + `time_sessions` + memory counts)
2. Work Timeline (unified chronological stream of activities and memories)
3. Decisions
4. Blockers (open vs. resolved)
5. Learnings
6. Next Steps (pending vs. completed)
7. Resources
8. Context Resume (deterministic "where you left off" synthesis)

Basic **Context Resume** works instantaneously on-device with zero network and zero AI.

### Pillar 3: Honest, Grounded Hybrid AI
Optional AI augments Morrow in three tightly bounded workflows:
1. **Smart Capture:** Unstructured text/voice transcript → structured draft (`activity` + classified `memory_items`) → **user review & approval** → save.
2. **Ask Morrow:** Natural-language question → user-scoped local/cloud retrieval → grounded answer with **mandatory source citations** or explicit *"Not found in your records."*
3. **Project Intelligence:** Project memories & timeline → synthesized brief stored in `ai_artifacts` with **source references** and staleness tracking, never overwriting user records.

### Pillar 4: Calm, Trustworthy Offline-First Experience
- Preserve the **Warm Editorial + Premium Minimalism** design language (`#F5F4EF` / `#191A17` canvas, `#777C63` / `#A7AD8B` olive, `#B8795C` / `#D19A7B` clay, Geist typography, tabular numerals).
- Preserve local SQLite (`expo-sqlite`) as the immediate operational source of truth, backed by the durable `sync_outbox` and Supabase PostgreSQL with strict Row Level Security (`FORCE ROW LEVEL SECURITY`).
- Preserve every existing user's projects, activities, time sessions, reflections, and saved reports intact across upgrades.

---

## 4. Non-Goals & Guardrails

1. **Not a Jira / Linear / Todoist clone:** `Next Steps` exist to resume context on active work, not to build complex sprints, story points, sub-task trees, or recurring chores.
2. **No fabricated data:** Never invent hours, trends, decisions, dates, or citations (preserving the existing honesty rule from `CLAUDE.md`).
3. **No silent surveillance:** Never passively read unrelated apps, background clipboard contents, browser history, or microphone audio.
4. **No duplicate sources of truth:** Duration totals and work logs remain owned by `activities` + `time_sessions`; Project Brain summaries are computed views (or explicitly labeled `ai_artifacts`), never duplicated authoritative tables.
5. **No AI keys in the mobile client:** Provider credentials stay strictly in server-side Supabase Edge Functions.

---

## 5. Companion Blueprint Documents

1. [`existing-product-audit.md`](./existing-product-audit.md) — Verified audit of current codebase, schemas, sync, auth, UI, and tests.
2. [`work-memory-domain-model.md`](./work-memory-domain-model.md) — Entity schemas, relationships, validation, and sync specs.
3. [`project-brain-specification.md`](./project-brain-specification.md) — Project Brain structure, source vs. computed distinction.
4. [`context-resume-specification.md`](./context-resume-specification.md) — Deterministic Context Resume rules, tie-breakers, and edge cases.
5. [`hybrid-ai-architecture.md`](./hybrid-ai-architecture.md) — Optional AI workflows, Edge Function boundary, grounding, and search evaluation.
6. [`capture-architecture.md`](./capture-architecture.md) — Manual, timer-derived, voice, link/doc, and future GitHub capture + deduplication.
7. [`navigation-and-ux-plan.md`](./navigation-and-ux-plan.md) — 4-tab + Persistent Capture mapping from current 24 routes.
8. [`database-and-sync-migration-plan.md`](./database-and-sync-migration-plan.md) — SQLite & Supabase migrations, RLS, outbox order, sign-out, and rollback.
9. [`implementation-roadmap.md`](./implementation-roadmap.md) — Dependency-ordered implementation tickets.
10. [`acceptance-criteria.md`](./acceptance-criteria.md) — Feature acceptance criteria and Unit / Integration / Device test strategy.
11. [`architecture-decisions.md`](./architecture-decisions.md) — Formal Architecture Decision Records (ADRs).
