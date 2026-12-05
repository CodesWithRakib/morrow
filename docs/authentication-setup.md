# Authentication & Environment Setup Guide: Morrow

This guide documents Morrow's frictionless Supabase email/password authentication setup for **Development** (no custom SMTP or email provider required) alongside **Staging** and **Production** verification policies, PKCE deep links, and password recovery readiness.

---

## 1. Environment Auth Policy Matrix

Morrow enforces environment-aware verification rules via `src/infrastructure/auth/authPolicy.ts`:

| `EXPO_PUBLIC_APP_ENV` | `EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION` | Behavior |
|---|---|---|
| `development` (default) | `optional` (default) | Immediate signup & authenticated session creation without email confirmation (requires **Confirm email = OFF** in Supabase Dev project) |
| `development` | `required` | Waits for email confirmation before signing in |
| `staging` | `optional` (default) or `required` | Configurable per staging test cycle |
| `production` | **Must be `required`** | Enforces verified email; refuses to start/sign up if unset or set to `optional`/`disabled` (`AUTH_POLICY_CONFLICT`) |

> **Safety Rule:** Production builds never silently disable email verification. If `EXPO_PUBLIC_APP_ENV=production` is configured without `EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION=required`, Morrow fails safely with `AUTH_POLICY_CONFLICT`.

---

## 2. Manual Supabase Dashboard Setup for Development (No SMTP Required)

To allow immediate registration and login without configuring custom SMTP, Resend, or a custom domain during development:

1. Open your Supabase Dashboard → **Authentication → Providers → Email**.
2. Toggle **Confirm email** to **OFF** and click **Save**.
3. Keep **Enable Email Signup** **ON**.
4. *(Existing unverified users)* Any account created earlier while **Confirm email** was ON remains unconfirmed in `auth.users`. Either:
   - Click **Confirm User** (or delete & recreate the test user) in **Supabase Dashboard → Authentication → Users**, or
   - Have the user confirm via the original email if still valid. Morrow safely rejects unverified sign-ins with `AUTH_EMAIL_NOT_VERIFIED` instead of bypassing verification.

Do **not** alter database migrations or weaken PostgreSQL RLS policies; all user data remains strictly isolated via `auth.uid() = user_id` (`supabase/migrations/0002_rls_and_functions.sql`).

---

## 3. Session Persistence, PKCE & Offline Mode

- **Client Configuration (`src/infrastructure/supabase/client.ts`):**
  - `storage`: `expo-secure-store` on Android/iOS, `localStorage` on Web
  - `flowType: 'pkce'`
  - `autoRefreshToken: true`
  - `persistSession: true`
  - `detectSessionInUrl: false`
- **Offline Workspace:** Users can still use Morrow completely offline via local SQLite (`authService.startLocalWorkspace()`), and authenticated users' mutations queue into `sync_outbox` automatically when offline.

---

## 4. Deep-Link Routes & Future Verified-Email / Password Recovery Flow

Morrow preserves full PKCE deep-link infrastructure so you can turn on email verification and password recovery anytime later when SMTP is configured:

- **Redirect URL Helper:** `src/infrastructure/auth/authRedirect.ts` (`Linking.createURL(...)`)
- **Email Verification Route:** `app/auth/callback.tsx` (`morrow-dev://auth/callback`, `morrow-staging://auth/callback`, `morrow://auth/callback`)
- **Password Recovery Route:** `app/auth/reset.tsx` (`morrow-dev://auth/reset`, `morrow-staging://auth/reset`, `morrow://auth/reset`)

### Supabase Dashboard URL Allowlist (Needed for Recovery & Future Production Verification)
Under **Authentication → URL Configuration**:
1. **Site URL:** Set to your production web/app landing URL (not unused `localhost:3000`).
2. **Redirect URLs:** Add:
   - `morrow-dev://auth/callback` & `morrow-dev://auth/reset`
   - `morrow-staging://auth/callback` & `morrow-staging://auth/reset`
   - `morrow://auth/callback` & `morrow://auth/reset`
   - *(Expo Go LAN testing only)* `exp://<YOUR_LAN_IP>:8081/--/auth/callback` & `exp://<YOUR_LAN_IP>:8081/--/auth/reset`

---

## 5. Email Templates (When Verification / Recovery SMTP Is Enabled)

In **Authentication → Email Templates**, ensure **Confirm Signup** and **Reset Password** use `{{ .ConfirmationURL }}` so Supabase appends the PKCE `?code=...` query parameter cleanly.

---

## 6. Android Deep-Link Testing Commands

```bash
# Development build deep-link test (email callback)
adb shell am start -W -a android.intent.action.VIEW -d "morrow-dev://auth/callback?code=TEST_CODE" com.morrow.app.dev

# Development build deep-link test (password reset)
adb shell am start -W -a android.intent.action.VIEW -d "morrow-dev://auth/reset?code=TEST_CODE" com.morrow.app.dev
```

---

## 7. Production Checklist
1. Set `EXPO_PUBLIC_APP_ENV=production`.
2. Set `EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION=required`.
3. Enable **Confirm email = ON** in the production Supabase project and configure a custom SMTP provider (Resend, Postmark, SES, etc.).
4. Verify `morrow://auth/callback` and `morrow://auth/reset` are in Supabase Redirect URLs.
5. Build via `eas build --platform android --profile production`.
