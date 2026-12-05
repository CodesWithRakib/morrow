# Morrow — *Your work, remembered.*

Morrow is an Android-first, offline-capable personal work memory, work activity journal, timestamp-based time tracker, and deterministic reporting application built with **Expo SDK 58**, **React Native**, **TypeScript (strict mode)**, **Expo SQLite**, and **Supabase**.

---

## Core Capabilities

- **3-Second Capture (`S12`):** Central Capture sheet supporting **Quick Note**, **Start Timer**, and **Manual Log** with draft preservation.
- **Timestamp-Based Timer Engine (`S06`):** Computes elapsed time deterministically from persisted UTC timestamps (`started_at`, `paused_at`, `accumulated_paused_seconds`) so timers survive app closure, process kill, and device restarts.
- **Offline-First Durability:** Local SQLite source-of-truth + Durable Outbox + exponential backoff retries + non-destructive conflict preservation (`sync_conflicts`).
- **Searchable Journal & Calendar (`S08`, `S09`, `S21`):** Grouped work history, local-timezone calendar navigation, and cross-entity global search.
- **Deterministic Reports (`S17`–`S20`):** Honest Daily and Weekly reports derived strictly from stored records (no double-counting overlapping sessions, no fabricated figures) with an editable Report Editor, clipboard copy, and native share.
- **Privacy & Ownership (`S22`–`S24`):** Row Level Security (PostgreSQL RLS), SecureStore token storage, full JSON data export, and transparent account deletion.

---

## Tech Stack

- **Mobile:** Expo SDK 58 (`expo-router`, `expo-sqlite`, `expo-secure-store`, `expo-notifications`, `expo-haptics`, `expo-sharing`, `expo-file-system`)
- **UI & Motion:** Custom Warm Editorial Design System, Geist Sans, `react-native-svg` custom illustrations, `react-native-reanimated`, `react-native-gesture-handler`
- **State & Forms:** TanStack Query v5, Zustand v5, React Hook Form v7, Zod
- **Backend:** Supabase Auth + PostgreSQL + RLS (`supabase/migrations/`)
- **Testing:** Jest, React Native Testing Library, Maestro E2E

---

## Getting Started

1. **Copy environment template:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (and optional Google OAuth / Sentry values).

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run quality checks & tests:**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   ```

4. **Start Expo Metro server:**
   ```bash
   npx expo start
   ```

5. **Apply Supabase database migrations:**
   Run the SQL files in `supabase/migrations/` against your Supabase project via `supabase db push` or the Supabase SQL Editor.

---

## Documentation Index

- **Product:** [`docs/product/`](./docs/product/01-product-vision.md)
- **Design & 24 Screens:** [`docs/design/`](./docs/design/03-screen-specifications.md)
- **Architecture & Domain:** [`docs/architecture/`](./docs/architecture/01-system-design.md)
- **API & Errors:** [`docs/api/`](./docs/api/api-contract.md)
- **Quality & Planning:** [`docs/quality/`](./docs/quality/test-strategy.md), [`docs/planning/`](./docs/planning/master-roadmap.md)
- **Status & Log:** [`docs/IMPLEMENTATION-STATUS.md`](./docs/IMPLEMENTATION-STATUS.md), [`docs/PROGRESS-LOG.md`](./docs/PROGRESS-LOG.md)
