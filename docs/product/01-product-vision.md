# 01 — Product Vision: Morrow

## 1. Identity

- **Product Name:** Morrow
- **Tagline:** *Your work, remembered.*
- **Category:** Personal Work Memory, Work Activity Journal, Time Tracking, and Professional Reporting
- **Primary Platform:** Android (first-class), engineered with an iOS-ready cross-platform React Native / Expo architecture.

---

## 2. Problem Statement

Developers, freelancers, consultants, and remote professionals execute dozens of meaningful work moments every day across codebases, client calls, reviews, research, and troubleshooting. Yet human memory of daily work decays rapidly.

Without a low-friction work memory system, professionals consistently struggle with:

1. **Recall failure:** Forgetting what they worked on yesterday, last Tuesday, or two weeks ago during standups, client check-ins, or performance reviews.
2. **Time ambiguity:** Not knowing how much time actually went into a project, feature, or client engagement.
3. **Status blindness:** Losing track of which activities were completed, which remain in progress, and what needs attention tomorrow.
4. **Reporting friction:** Spending Friday afternoons or end-of-month evenings reconstructing work logs from Git commits, chat threads, and calendar fragments.
5. **Tool fatigue:** Heavy project management tools (Jira, Asana, Linear) optimize for team coordination and ticket bureaucracy, not personal work memory. Generic timers lack context, and note apps lack structured time and reporting.

---

## 3. Product Vision

**Morrow gives independent and technical professionals a calm, trustworthy personal record of their work.**

It combines three focused capabilities into one cohesive mobile experience:

1. **Frictionless Capture:** Recording a work moment—via a 3-second Quick Note, a reliable timestamp-based Timer, or a Manual Log—takes minimal effort and works completely offline.
2. **Searchable Work Memory:** A clean chronological Journal and Calendar let users browse, filter, reflect on, and verify their actual work history by day, week, or project.
3. **Data-Grounded Professional Reporting:** Deterministic Daily and Weekly Reports transform recorded activities, time sessions, and reflections into honest, structured summaries ready to copy, edit, and share with clients or managers.

---

## 4. Target Audience

### Primary Users
- **Software Developers:** Track deep-work coding blocks, debugging sessions, PR reviews, and architectural tasks for daily standups and sprint retrospectives.
- **Freelancers & Independent Consultants:** Maintain accurate, defensible records of time and deliverables across multiple client projects without bloated agency software.
- **Remote Professionals:** Maintain visibility and personal clarity across asynchronous workdays.

### Secondary Users
- **Solo Founders & Small Business Operators:** Keep an intentional log of operational, product, and client work.
- **Professionals Building a Personal Work Archive:** Anyone needing a private, durable record of accomplishments over time.

---

## 5. Product Philosophy & Guardrails

1. **Capture first, organize later:** A user should never be blocked from logging work because they haven't picked a project, category, or duration yet.
2. **Extremely low friction:** Capturing a basic activity must succeed in seconds from anywhere in the app via the central Capture action.
3. **Never fabricate user activity:** Every duration, count, breakdown, and report line item must trace directly to persisted user records. Missing data remains visibly missing.
4. **Users own their data:** Local-first SQLite storage, explicit export capabilities, transparent account deletion, and strict Row Level Security (RLS) on cloud sync.
5. **Offline capture is mandatory:** Subways, flights, cafés, and poor mobile reception must never prevent logging work or running a timer.
6. **Calm, editorial, and focused:** Warm visual minimalism inspired by editorial stationery and thoughtful software—never noisy dashboards, streak gimmicks, or gamified dopamine traps.
7. **The central entity is a Work Activity, not a Task:** Morrow records *what you worked on* and *when/how long you worked on it*, rather than acting as a sprawling to-do or ticket backlog.

---

## 6. Explicit Product Boundaries (What Morrow Will Not Become)

Morrow will intentionally **not** become:
- A multi-user team project management platform (no Kanban boards, sprint velocity charts, or team assignments).
- A real-time team collaboration or chat tool.
- A complex GTD/recurring-task manager with nested subtasks and dependency graphs.
- A social productivity network with leaderboards or public streaks.
- A generic Pomodoro interval buzzer with forced 25/5 countdown rules.

---

## 7. Long-Term Evolution (Post-MVP Horizon)

Once the offline-first core, timer engine, journal, and deterministic reporting are rock-solid in production:
- Grounded AI-assisted report tone/clarity rewriting (strictly constrained to recorded activities, previewed before replacement, never inventing work).
- Voice-first capture (including multilingual / Bangla voice notes).
- Optional CSV/PDF export and developer activity imports (e.g., GitHub commit context).
- Optional billable-hour tagging for freelancers.
