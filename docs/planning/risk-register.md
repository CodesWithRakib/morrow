# Risk Register: Morrow

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| **R1** | Expo SDK 58 / React 19 peer dependency mismatch with third-party libs | Medium | High | Install via `npx expo install` first, run `npx expo-doctor`, verify Jest preset compatibility early in Phase 1. |
| **R2** | Double-counted time when users log overlapping manual + timer sessions | Medium | High | Enforce interval-union merging (`mergeIntervals`) in all Today, Project, and Report totals, plus proactive overlap warnings on Manual Entry. |
| **R3** | Timer drift or loss on Android backgrounding / process kill | High | Critical | Persist UTC timestamps (`started_at`, `paused_at`, `accumulated_paused_seconds`) immediately to SQLite; compute elapsed deterministically from clock delta. |
| **R4** | Silent overwrite during offline multi-device sync | Medium | High | Use optimistic `version` checks + `sync_conflicts` preservation table; never silently drop conflicting local edits. |
| **R5** | Missing Supabase/Google OAuth credentials in local CI or evaluation | High | Medium | Support clean `.env.example`, graceful unconfigured detection (`AUTH_NOT_CONFIGURED`), and full local-first workspace verification without crashing. |
| **R6** | Android SDK absent on current build workstation | High | Medium | Verify locally via TypeScript, ESLint, Jest/RNTL, Metro bundling, and configure `eas.json` for cloud Android APK/AAB builds + Maestro E2E definitions. |
