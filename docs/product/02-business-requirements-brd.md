# 02 — Business Requirements Document (BRD): Morrow

## 1. Document Purpose

This Business Requirements Document defines the business problem, target users, strategic goals, functional and non-functional requirements, technical/business constraints, and measurable success criteria for **Morrow** (Android-first personal work memory and reporting application).

---

## 2. Business Problem & Opportunity

Knowledge workers and independent contractors lose significant billable accuracy, career narrative, and mental clarity because work logging is fragmented across sticky notes, chat messages, timers, and memory. Existing tools fall into two flawed extremes:
- **Enterprise PM tools:** Too heavy for rapid personal capture on mobile.
- **Simple timers / note apps:** Lack structured project association, accurate session history, and professional report generation.

**Business Opportunity:** Deliver a mobile-first, offline-capable personal work ledger that makes daily capture effortless and turns raw work records into trustworthy client/manager-ready reports.

---

## 3. Target Users & Market Segments

| Segment | Core Need | Primary Value from Morrow |
|---|---|---|
| **Software Developers** | Recall daily/weekly engineering progress for standups and reviews | Fast activity capture, accurate timer/manual logs, Daily & Weekly reports |
| **Freelancers & Consultants** | Track hours across client engagements accurately offline & online | Project-grouped durations, conflict-aware manual logs, shareable summaries |
| **Remote Workers** | Maintain personal accountability and daily closure | Today dashboard, Daily Reflection, calm non-intrusive reminders |
| **Solo Operators** | Keep a searchable archive of business work | Searchable Journal, Calendar history, data export & ownership |

---

## 4. Business Goals

1. **G1 — Capture Speed:** Enable users to record a work activity in under 5 seconds from app open or any primary screen.
2. **G2 — Data Trustworthiness:** Guarantee zero fabricated metrics, accurate timestamp-based timer recovery across app kills/restarts, and zero silent data loss offline.
3. **G3 — Reporting Utility:** Produce deterministic, ready-to-share Daily and Weekly work reports directly from stored activities, sessions, and reflections.
4. **G4 — Privacy & Data Ownership:** Enforce strict per-user data isolation (PostgreSQL RLS), secure credential handling, JSON data export, and full account deletion.
5. **G5 — Cross-Platform Scalability:** Ship Android-first on a clean React Native / Expo codebase whose domain, persistence, and UI layers require no rewrite for iOS release.

---

## 5. High-Level Functional Requirements

| ID | Requirement Area | Description |
|---|---|---|
| **FR-01** | **Onboarding & Auth** | Custom email/password signup & login, password recovery, email verification support, optional Google OAuth (when configured), work preferences, and optional first project setup. |
| **FR-02** | **Project Management** | Create, edit, search, and archive projects with validated names and curated colors. Project association on activities is optional; archived projects preserve historical links. |
| **FR-03** | **Rapid Activity Capture** | Central Capture Bottom Sheet supporting 3 modes: Quick Note (instant save), Start Timer (live session), and Manual Log (detailed historical/dated entry). |
| **FR-04** | **Timestamp-Based Timer** | Single active timer per user with start, pause, resume, stop-and-save, and discard-with-confirmation. Survives app backgrounding, process kill, and device reboot via persisted timestamps. |
| **FR-05** | **Activity Lifecycle** | View activity details, edit metadata/durations/times with conflict & unsaved-change protection, and soft-delete with confirmation or undo. |
| **FR-06** | **Today & Reflections** | Today dashboard showing greeting, date, tracked total (non-overlapping), optional target progress, active timer, recent timeline, and autosaved offline-capable Daily Reflection. |
| **FR-07** | **Journal & Calendar** | Chronological grouped timeline with search, project/date filters, sort order, pagination, and a monthly Calendar view respecting local timezone. |
| **FR-08** | **Global Search** | Search across user-owned activities, projects, daily notes, and saved reports with recent searches, project/date filters, and match highlighting. |
| **FR-09** | **Deterministic Reports** | Reports overview, Daily Report, Weekly Report (local week convention), and editable Report Editor with copy/share/save; strictly grounded in stored records. |
| **FR-10** | **Offline-First Sync** | Local SQLite persistence with durable outbox queue, exponential backoff retries, idempotency keys, sync cursor, soft-delete tombstones, and safe conflict handling. |
| **FR-11** | **Settings & Notifications** | Profile management, System/Light/Dark appearance switching, contextual notification permissions with quiet hours, data export, and account deletion. |

---

## 6. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| **NFR-01** | **Offline Reliability** | 100% of core capture, timer, journal browse, reflection, and report generation features must function offline against local SQLite. |
| **NFR-02** | **Timer Accuracy** | Elapsed time must be computed from persisted UTC/epoch timestamps and intervals, never accumulated JS `setInterval` ticks. |
| **NFR-03** | **Security & Isolation** | All cloud tables enforced with Supabase PostgreSQL RLS (`auth.uid() = user_id`). Zero service-role keys in client bundle. Auth tokens in SecureStore. |
| **NFR-04** | **Accessibility** | Minimum 48dp touch targets, screen reader (`accessibilityLabel`/`accessibilityRole`), dynamic font scaling, WCAG-aware contrast in Light & Dark themes, reduced-motion support. |
| **NFR-05** | **Responsive Layout** | Verified layout integrity across compact (360dp), standard (393dp), and large (432dp) Android widths, plus edge-to-edge safe areas. |
| **NFR-06** | **Performance** | Cold launch to interactive Today screen under 2.0s on mid-tier Android; 60fps scrolling on timeline lists; zero heavy blocking sync on UI thread. |
| **NFR-07** | **Maintainability** | TypeScript `strict: true`, Zod single-source validation, modular feature architecture, automated unit, integration, and E2E test suites. |

---

## 7. Constraints & Assumptions

1. **Platform Constraint:** Android-first delivery via Expo SDK 58 + React Native + EAS Build; no native-only code that breaks future iOS compilation without platform guards.
2. **Backend Constraint:** Supabase Auth + PostgreSQL + RLS; no custom always-on backend server required for MVP.
3. **Credential Constraint:** External service keys (Supabase URL/Anon Key, Google OAuth Client IDs, Sentry DSN) are supplied via environment variables (`.env.local`); application must degrade gracefully or run local/offline flows cleanly if cloud credentials are absent during local dev/testing.
4. **Scope Constraint:** No AI report rewriting, team collaboration, billing/invoicing, or Kanban task management in MVP.
5. **Timezone Assumption:** Activity dates (`YYYY-MM-DD`) and Daily/Weekly groupings follow the user's configured or device local timezone, while instant timestamps (`started_at`, `ended_at`, `created_at`) are stored in UTC ISO-8601.

---

## 8. Success Criteria

1. **Functional Completeness:** All 24 specified screens implemented with real navigation, persistence, loading/empty/error states, and zero placeholder buttons.
2. **Test Verification:** Unit tests pass for timer engine, deterministic reports, overlap/duration rules, Zod schemas, and offline outbox sync; integration/component tests pass for core flows.
3. **Security Verification:** RLS policies cover `SELECT`, `INSERT`, `UPDATE`, `DELETE` for every user table; no secrets committed to repo.
4. **Design Verification:** Both Light and Dark themes consistently use semantic tokens with custom Morrow SVG illustrations and editorial typography.
