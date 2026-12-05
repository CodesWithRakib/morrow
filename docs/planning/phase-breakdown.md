# Phase Breakdown: Morrow

Each phase defines concrete deliverables, verification commands, and exit criteria.

## Phase 0 — Research & Product Foundation
- **Deliverables:** Product, Design, Architecture, API, Quality, Planning docs + `.env.example`, `.gitignore`, `README.md`, `CONTRIBUTING.md`, `CLAUDE.md`.
- **Verification:** Cross-document audit ensuring all 24 screens, 7 core entities, timer math, offline sync, and security rules match.

## Phase 1 — Project Foundation & Design System
- **Deliverables:** Expo SDK 58 project (`tsconfig.json` strict, `app.config.ts`, ESLint/Prettier, Jest + RNTL), design tokens, Geist font loading, `ThemeProvider`, all reusable components (`BrandMark`, `BrandIllustration`, `FloatingDock`, buttons, inputs, sheets, dialogs, skeletons, toasts), and root navigation skeleton.
- **Exit Criteria:** `tsc --noEmit`, `eslint`, and design-system unit/component tests pass.

## Phase 2 — Authentication & Onboarding (S01–S04)
- **Deliverables:** Supabase client + `SecureStore` adapter, Zod auth schemas, custom Login/Signup/Forgot Password UI, Welcome, Work Preferences, First Project Setup, and onboarding/auth route guard.
- **Exit Criteria:** Validation, auth state transitions, and onboarding persistence tested.

## Phase 3 — Projects & Activity Capture (S10–S16)
- **Deliverables:** SQLite migrations & typed repositories (`projects`, `activities`, `time_sessions`), Project Library/Detail/Create-Edit-Archive, CaptureSheet (`Quick Note`, `Start Timer` hook, `Manual Log`), Manual Time Entry with overlap check, Activity Detail & Edit with unsaved guard.
- **Exit Criteria:** Project archive preserves history; overlap detection & CRUD tests pass.

## Phase 4 — Timer Engine (S06)
- **Deliverables:** Pure `timerEngine.ts` + SQLite persistence + `ActiveTimerDetail` screen + Today active timer widget + abandoned >12h recovery + duplicate-start guard.
- **Exit Criteria:** Timer unit & persistence recovery tests pass across pause/resume/kill/clock-jump cases.

## Phase 5 — Today, Reflection, Journal, Calendar & Search (S05, S07, S08, S09, S21)
- **Deliverables:** Today Dashboard with merged non-overlapping totals, Daily Reflection with debounced offline autosave, grouped Journal Timeline with filters & pagination, local-timezone Calendar view, Global Search with recent searches & highlighting.
- **Exit Criteria:** Interval merging, calendar transitions, and search query tests pass.

## Phase 6 — Reports (S17–S20)
- **Deliverables:** Deterministic Daily & Weekly report generators, Reports Overview with real period comparisons & accessible charts, Report Editor preserving `generated_content` vs `edited_content`, native Share & Clipboard Copy.
- **Exit Criteria:** Deterministic report unit tests confirm zero double-counting and honest empty states.

## Phase 7 — Offline Sync & Supabase Backend
- **Deliverables:** SQLite `sync_outbox` & `sync_conflicts`, Sync Worker with exponential backoff & dependency order, Supabase SQL migrations (`0001_initial_schema.sql`, `0002_rls_and_functions.sql`), `SyncIndicator` wiring.
- **Exit Criteria:** Sync engine tests & RLS SQL policy checks pass.

## Phase 8 — Settings, Notifications & Privacy (S22–S24)
- **Deliverables:** Profile & Settings, Appearance live switcher, Notification Preferences with contextual permission & quiet hours, JSON Data Export (`expo-file-system` + `expo-sharing`), Account Deletion flow.
- **Exit Criteria:** Notification scheduling/quiet-hours tests and export generation tests pass.

## Phase 9 & 10 — Quality, Security, E2E & Release
- **Deliverables:** Security secret scan, full Jest regression run, Maestro E2E flows (`.maestro/`), `eas.json`, adaptive icon/splash SVG/PNG generation, `PRIVACY.md` & release notes.
- **Exit Criteria:** Zero TypeScript errors, zero lint errors, all automated tests green, EAS config valid.
