# 01 — System Design: Morrow

## 1. Architectural Overview

Morrow is a **local-first, offline-capable mobile application** built on **Expo SDK 58 (React Native + TypeScript strict mode)** backed by **Supabase Authentication** and **Supabase PostgreSQL with Row Level Security (RLS)**.

```text
+-------------------------------------------------------------------+
|                     Morrow Mobile Client (Expo)                   |
|                                                                   |
|  [Screens / Expo Router]  <--->  [Design System & Illustrations]  |
|            |                                                      |
|            v                                                      |
|  [Feature Hooks & TanStack Query]  +  [Zustand UI/Draft Store]    |
|            |                                                      |
|            v                                                      |
|  [Pure Domain Layer] (Timer Engine, Overlap Merger, Report Gen)   |
|            |                                                      |
|            v                                                      |
|  [SQLite Repository Layer]  --->  [Durable Sync Outbox]           |
|            |                                |                     |
+------------|--------------------------------|---------------------+
             |                                | (HTTPS / REST / RPC)
             v                                v
   (On-Device SQLite DB)          +---------------------------------+
   + SecureStore (Auth Tokens)    |        Supabase Cloud           |
                                  |  - Auth (Email/Password/OAuth)  |
                                  |  - PostgreSQL + RLS             |
                                  |  - Security-Definer RPCs        |
                                  +---------------------------------+
```

---

## 2. Core Architectural Principles

1. **Local SQLite as Immediate Operational Source of Truth:**
   - Every user read and write executes against local `expo-sqlite` first.
   - UI never blocks on network latency to record a Quick Note, start a timer, log manual time, or write a daily reflection.
2. **Pure, Framework-Independent Domain Core:**
   - Timer math, interval merging (preventing double-counting), overlap detection, Zod validation schemas, and deterministic report generation live in `src/domain/` as pure TypeScript modules with zero React/Expo dependencies—making them 100% unit-testable in Jest and portable across Android/iOS.
3. **Strict Data Ownership & Zero Trust Client Boundaries:**
   - Every entity carries `user_id`.
   - Every PostgreSQL table enforces RLS (`auth.uid() = user_id`) for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.
   - Only `EXPO_PUBLIC_SUPABASE_ANON_KEY` ships in the mobile bundle; service-role keys are strictly forbidden.
4. **Resilient Degradation:**
   - If offline, mutations queue in `sync_outbox`.
   - If Supabase environment variables are unconfigured in local development/testing, auth/sync adapters fail gracefully with explicit local-workspace messaging instead of crashing.

---

## 3. Data Ownership & Security Boundaries

- **Client-side boundary:** SecureStore holds Supabase session tokens; SQLite holds encrypted-at-OS-level local app sandbox data scoped by `user_id`. Signing out or deleting account clears user rows and auth tokens cleanly.
- **Server-side boundary:** Supabase Auth validates JWTs; PostgreSQL RLS verifies `auth.uid()` on every row; RPC functions (`delete_user_account`, `sync_push_batch`, `sync_pull_changes`) execute with strict `auth.uid()` checks.

---

## 4. Scaling & Performance Considerations

- **Timeline Pagination & Indexed Queries:** Composite SQLite and PostgreSQL indexes on `(user_id, activity_date DESC)` and `(user_id, deleted_at)` keep Journal, Today, and Reports fast even across 10,000+ activity rows.
- **Cursor-Based Incremental Sync:** Pull sync fetches only rows modified since `last_sync_at` cursor, avoiding full-database downloads.
- **iOS Readiness:** All storage (`expo-sqlite`, `expo-secure-store`), notifications, haptics, sharing, and UI primitives use cross-platform Expo APIs; Android-specific behavior (hardware back handler, edge-to-edge navigation bar) is cleanly isolated.
