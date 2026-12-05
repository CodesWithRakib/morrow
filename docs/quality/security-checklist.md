# Security Checklist: Morrow

- [x] Supabase RLS enabled and forced on all user tables (`profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, `sync_metadata`).
- [x] Explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` RLS policies scoped to `auth.uid()`.
- [x] `SUPABASE_SERVICE_ROLE_KEY` never referenced in `src/` or `app/` or prefixed with `EXPO_PUBLIC_`.
- [x] Auth session tokens stored in `expo-secure-store`, never plain unencrypted AsyncStorage.
- [x] `.env` and `.env*.local` ignored in `.gitignore`.
- [x] Account deletion executed server-side via authenticated `delete_own_account()` RPC + full local SQLite/SecureStore purge.
- [x] Logging & Sentry scrubbing strips emails, auth tokens, and journal note contents.
- [x] All user-provided inputs validated with Zod before persistence or network transmission.
