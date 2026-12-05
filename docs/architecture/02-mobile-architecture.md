# 02 — Mobile Application Architecture: Morrow

## 1. Directory Structure

```text
app/                          # Expo Router v58 file-based routes (thin screen wrappers)
src/
  design-system/
    tokens/                   # Semantic light/dark colors, spacing, radii, typography
    theme/                    # ThemeProvider, useTheme, appearance persistence
    components/               # Reusable accessible UI primitives
    illustrations/            # Original Morrow SVG artwork
  domain/
    entities/                 # Pure TypeScript domain types
    schemas/                  # Centralized Zod validation schemas
    services/                 # Timer engine, interval merger, report generator, overlap check
  infrastructure/
    sqlite/                   # Schema migrations, DB client, typed repositories
    supabase/                 # Supabase client, SecureStore auth storage adapter, RPCs
    sync/                     # Outbox queue, sync worker, backoff, conflict handler
    notifications/            # Contextual permissions, quiet hours, local scheduling
    export/                   # Full user JSON export & sharing
  features/
    auth/                     # Auth hooks, custom forms, session state
    onboarding/               # Onboarding draft & route guards
    dashboard/                # Today screen hooks & widgets
    capture/                  # CaptureSheet & draft persistence
    timer/                    # Active timer controller & recovery hooks
    activities/               # Activity CRUD hooks & UI helpers
    journal/                  # Timeline pagination, filters, calendar data
    projects/                 # Project CRUD & archive hooks
    reports/                  # Daily/weekly report hooks & editor persistence
    search/                   # Global search & recent search store
    settings/                 # Profile, appearance, notification & account hooks
  shared/
    hooks/                    # AppState, NetInfo, reduced motion, debounce
    utils/                    # Date/timezone helpers, formatting, UUID v4, logger
    types/                    # Shared Result/Error/Pagination types
```

---

## 2. State Management Split

| State Category | Tool | Examples |
|---|---|---|
| **Persistent Domain Data** | `expo-sqlite` + TanStack Query | Activities, Projects, TimeSessions, DailyNotes, SavedReports, Profile |
| **Ephemeral UI / Draft State** | Zustand | Active theme override cache, CaptureSheet open/draft state, Toast queue, Onboarding step draft |
| **Form State & Validation** | React Hook Form + Zod (`zodResolver`) | Auth forms, Project form, Manual Time Entry, Edit Activity |
| **Navigation State** | Expo Router | URL params, deep links, tab bar state, hardware back interception |

---

## 3. Lifecycle & AppState Handling

- **App Launch:**
  1. Load local SQLite & run deterministic numbered migrations.
  2. Restore Theme preference immediately (avoiding white flash).
  3. Hydrate Auth session from SecureStore + local Profile.
  4. Recover any `running` or `paused` `TimeSession` and check for >12h abandoned-session threshold.
- **Foreground Transition (`AppState === 'active'`):**
  1. Recompute active timer elapsed seconds directly from `started_at` + paused accumulation.
  2. Trigger opportunistic background sync if online and authenticated.
- **Background Transition:**
  1. Flush pending debounced Daily Reflection drafts immediately.
  2. Active timer needs zero background JS interval because persisted timestamps remain exact.
