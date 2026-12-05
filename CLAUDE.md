# Agent & Engineering Instructions: Morrow (`CLAUDE.md`)

## Product Identity & Guardrails
- **Product:** Morrow — *"Your work, remembered."*
- **Core Entity:** Work Activity (`activities` + `time_sessions`), **not** a task/to-do backlog.
- **Design Direction:** Warm Editorial + Premium Minimalism (`#F5F4EF` / `#191A17` canvas, `#777C63` / `#A7AD8B` olive, `#B8795C` / `#D19A7B` clay, Geist Sans, tabular numerals). Avoid card-on-every-section bloat.
- **Honesty Rule:** Never fabricate activities, durations, chart trends, or percentages.

## Architecture Map
- `app/` — Expo Router v58 thin screens covering all 24 specified screens.
- `src/design-system/` — Tokens, ThemeProvider, Typography, Reusable Components, Original SVG Illustrations.
- `src/domain/` — Pure entities, Zod schemas, Timer Engine, Interval Merger, Deterministic Report Generator.
- `src/infrastructure/` — `sqlite/` (migrations + repositories), `supabase/` (client + SecureStore), `sync/` (durable outbox + backoff + conflicts), `notifications/`, `export/`.
- `src/features/` — Screen/feature hooks & stores.
- `supabase/migrations/` — Authoritative PostgreSQL schema, RLS policies, and RPCs.

## Required Checks After Changes
1. Run `npm run typecheck`
2. Run `npm run lint`
3. Run `npm test`
4. Update `docs/IMPLEMENTATION-STATUS.md` and `docs/PROGRESS-LOG.md` at phase boundaries.
