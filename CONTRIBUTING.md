# Contributing to Morrow

Thank you for contributing to Morrow. Please follow these engineering standards:

## 1. Architecture & Code Discipline
- **TypeScript Strict Mode:** Zero `@ts-ignore`, zero unjustified `any`.
- **Single Validation Source:** Define schemas once in `src/domain/schemas/` using Zod and reuse them across forms, repositories, and sync checks.
- **No Hardcoded Colors:** Always consume `useTheme().colors` tokens; support both Light and Dark themes.
- **Pure Domain Logic:** Keep timer math, interval merging, overlap checks, and deterministic report generation in `src/domain/services/` free of React/Expo UI dependencies.
- **Offline-First Writes:** Mutate local SQLite and enqueue to `sync_outbox` inside one transaction—never call Supabase directly from UI components for domain mutations.

## 2. Verification Before Merging
```bash
npm run typecheck
npm run lint
npm test
```

## 3. Security Rules
- Never commit `.env` or `.env.local`.
- Never place `SUPABASE_SERVICE_ROLE_KEY` or private credentials in `EXPO_PUBLIC_*` variables or client files.
- Every new Supabase table requires RLS enabled and `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies verified by tests.
