# 05 — MVP Scope & Out-of-Scope Boundaries: Morrow

## 1. MVP Definition

The Morrow MVP delivers a complete, production-grade, offline-first personal work memory application across all 24 specified screens, backed by SQLite + Supabase Auth/PostgreSQL with RLS, deterministic reporting, and full test coverage.

---

## 2. In-Scope (MVP)

### Core Platform & Quality
- Expo SDK 58 + React Native + Expo Router + TypeScript strict mode.
- Semantic Light & Dark themes (`System` / `Light` / `Dark`) with zero hardcoded component colors.
- Original custom SVG illustration suite (BrandMark, Welcome Hero, Capture, Project Organization, Empty States, Save Confirmation, Subtle Botanical Background).
- Accessibility baseline: 48dp targets, dynamic text scaling, screen-reader labels, reduced-motion support, 360dp/393dp/432dp responsive verification.

### Screens & Functional Capabilities (All 24 Screens)
1. **Onboarding & Auth (S01–S04):** Welcome, Work Preferences, custom Login/Signup/Forgot Password (plus optional Google OAuth hook when configured), First Project Setup.
2. **Today & Reflection (S05–S07):** Today Dashboard (non-overlapping tracked time, daily target, active timer banner, recent timeline), Active Timer Detail (timestamp engine), Daily Reflection (offline autosave).
3. **Journal & Activities (S08–S11):** Grouped Journal Timeline (search, project/date filters, sort, pagination), Monthly Calendar View, Activity Detail, Edit Activity (unsaved & conflict guards).
4. **Capture (S12–S13):** Central Capture Bottom Sheet (`Quick Note`, `Start Timer`, `Manual Log`) with draft retention, Manual Time Entry with overlap detection.
5. **Projects (S14–S16):** Project Library (Active/Archived, search, aggregate metrics), Project Detail (recent activities + project report link), Create/Edit/Archive Project.
6. **Reports (S17–S20):** Reports Overview, Daily Report, Weekly Report, Report Editor (deterministic generation, preserved baseline, copy/share/save).
7. **Search & Settings (S21–S24):** Global Search across activities/projects/notes/reports, Profile & Settings (JSON Data Export, Account Deletion), Appearance, Notification Preferences (contextual permissions, quiet hours, local scheduling).

### Data, Sync & Security
- Local SQLite schema + migrations + durable outbox + exponential backoff retries + idempotency keys + conflict preservation.
- Supabase PostgreSQL migrations + strict RLS policies (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) + database functions for atomic account deletion / sync helpers.

---

## 3. Explicitly Out-of-Scope (Deferred to Future Phases)

| Item | Reason Deferred |
|---|---|
| **AI-assisted report rewriting** | MVP mandates deterministic, 100%-verifiable reporting first; AI rewrite requires separate opt-in preview & guardrails in Phase 2+. |
| **Bangla / multilingual voice capture** | Requires speech-to-text pipeline and audio permissions beyond core text/timer MVP. |
| **Team workspaces, shared projects, permissions** | Morrow is strictly a personal work memory ledger, not a team collaboration suite. |
| **Kanban boards, subtasks, dependencies** | Violates "Activity, not Task" product boundary. |
| **Pomodoro interval enforcement / auto-break alarms** | Morrow uses calm, open-ended timestamp tracking rather than rigid Pomodoro timers. |
| **Billable rates, invoicing, client portals** | Financial/tax features add complexity outside MVP scope. |
| **CSV / styled PDF export** | MVP includes structured JSON full data export and plain-text/Markdown report copy & native share. |
| **GitHub / Jira / Linear auto-import** | Third-party OAuth webhooks deferred until core personal ledger is battle-tested. |
| **Web dashboard** | Mobile Android-first focus (Expo codebase remains cleanly structured for future platforms). |
