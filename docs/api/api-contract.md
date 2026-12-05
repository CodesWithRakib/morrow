# API Contract: Morrow (Supabase PostgREST + Auth + RPC)

## 1. Transport & Authentication

- **Base URL:** `${EXPO_PUBLIC_SUPABASE_URL}`
- **Headers:** `apikey: ${EXPO_PUBLIC_SUPABASE_ANON_KEY}`, `Authorization: Bearer <user_jwt>`
- **Security:** All table endpoints operate through Supabase PostgREST governed by PostgreSQL RLS (`auth.uid() = user_id`).

---

## 2. Authentication Endpoints (`supabase.auth`)

| Operation | SDK Call | Notes |
|---|---|---|
| Sign Up | `supabase.auth.signUp({ email, password, options: { data: { display_name } } })` | Triggers `handle_new_user()` to seed `profiles` row |
| Sign In | `supabase.auth.signInWithPassword({ email, password })` | Session persisted via SecureStore |
| Password Reset | `supabase.auth.resetPasswordForEmail(email, { redirectTo })` | Uses `morrow://auth/reset` deep link |
| OAuth Sign In | `supabase.auth.signInWithOAuth({ provider: 'google', options })` | Enabled when Google Client IDs configured |
| Sign Out | `supabase.auth.signOut()` | Followed by local session & store cleanup |

---

## 3. Sync Endpoints (PostgREST + RPC)

### Push Upsert (Per Entity Table)
- **Endpoint:** `POST /rest/v1/{table}?on_conflict=id`
- **Headers:** `Prefer: resolution=merge-duplicates,return=representation`
- **Tables:** `profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`
- **Idempotency:** Deterministic client UUID primary key ensures retries never create duplicate records.
- **Version Guard:** Uses RPC `upsert_entity_with_version_check` (or optimistic check before upsert) so conflicting remote updates (`remote.version > expected_version`) return `409 / SYNC_CONFLICT` cleanly instead of silent overwrite.

### Incremental Pull
- **Endpoint:** `GET /rest/v1/{table}?updated_at=gt.{cursor}&order=updated_at.asc`
- **Behavior:** Returns all user-owned rows (including soft-deleted tombstones `deleted_at IS NOT NULL`) modified after `cursor`.

---

## 4. Account Management RPCs

| RPC | Purpose | Auth Requirement |
|---|---|---|
| `upsert_sync_record(p_table, p_payload, p_expected_version)` | Atomic optimistic-concurrency upsert enforcing `auth.uid()` | Authenticated JWT |
| `delete_own_account()` | Deletes authenticated `auth.users` record (cascading all user data) | Authenticated JWT |
