# 07 — Authentication & Security Architecture: Morrow

## 1. Custom Authentication Flow

- **Provider:** Supabase Authentication (`@supabase/supabase-js`) behind custom Morrow UI (`S03`).
- **Session Persistence:** Custom storage adapter backed by `expo-secure-store` (Android Keystore / Keychain) so JWT access & refresh tokens are never stored in plain AsyncStorage or SQLite.
- **Supported Flows:**
  - Email + Password Sign Up (with Zod validation, minimum 8 chars, mixed character rules, email verification awareness).
  - Email + Password Sign In (inline error mapping, show/hide toggle).
  - Password Recovery (`resetPasswordForEmail` with deep-link redirect `morrow://auth/reset`).
  - Google OAuth (enabled cleanly when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is configured).
  - Local Workspace fallback notice when Supabase env vars are unconfigured during offline/local dev testing.

---

## 2. Secrets & Client Bundle Hygiene

- Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are exposed to the Expo bundle.
- `SUPABASE_SERVICE_ROLE_KEY` is **never** stored in `.env.example` as `EXPO_PUBLIC_*`, never imported in `src/`, and never shipped in mobile builds.
- Automated security test (`secret-exposure.test.ts`) scans `src/` and `app/` to fail CI if service-role patterns or hardcoded keys ever appear.

---

## 3. Row Level Security (RLS) Contract

Every user-owned PostgreSQL table enables `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` and `FORCE ROW LEVEL SECURITY;` with explicit policies:
- `SELECT`: `auth.uid() = user_id` (or `auth.uid() = id` on `profiles`)
- `INSERT`: `auth.uid() = user_id`
- `UPDATE`: `auth.uid() = user_id` (both `USING` and `WITH CHECK`)
- `DELETE`: `auth.uid() = user_id`

Client-side `WHERE user_id = ?` in SQLite is a convenience/isolation layer on device, never the cloud security boundary.

---

## 4. Data Export & Account Deletion

- **Data Export (`S22`):** Queries all local/remote user entities (`profile`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`), wraps in a versioned JSON envelope (`morrow-export-YYYY-MM-DD.json`), writes to `expo-file-system` cache, and opens `expo-sharing`.
- **Account Deletion (`S22`):**
  1. Prompts explicit confirmation (`"Type DELETE to permanently remove your account and all work records"`).
  2. Calls Supabase security-definer RPC `delete_own_account()` (which verifies `auth.uid()` and deletes `auth.users` row, cascading cleanly through all tables).
  3. Purges local SQLite rows for that `user_id`, clears SecureStore tokens, resets Zustand stores, and routes to Welcome (`S01`).

---

## 5. Privacy-Conscious Logging

- Production logger redacts emails, tokens, passwords, and reflection body text from error telemetry/breadcrumbs before sending to Sentry.
