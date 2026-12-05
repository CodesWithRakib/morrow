# Database Functions & Triggers: Morrow

## 1. `public.set_updated_at()`
- **Type:** `BEFORE UPDATE` trigger function.
- **Behavior:** Automatically sets `NEW.updated_at = now()` on `profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, and `sync_metadata`.

## 2. `public.handle_new_user()`
- **Type:** `AFTER INSERT ON auth.users` (`SECURITY DEFINER`, `SET search_path = public`).
- **Behavior:** Inserts an initial row into `public.profiles` (`id = NEW.id`, `email = NEW.email`, `display_name = COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))`).

## 3. `public.prevent_project_hard_delete_with_history()`
- **Type:** `BEFORE DELETE ON public.projects`.
- **Behavior:** Checks if any `activities` row references `OLD.id`. If count > 0 (and not a cascading user account deletion), raises exception `PROJECT_HAS_HISTORY` enforcing archival instead of destructive deletion.

## 4. `public.delete_own_account()`
- **Type:** RPC (`SECURITY DEFINER`, `SET search_path = public, auth`).
- **Behavior:**
  1. Verifies `v_uid := auth.uid()` is non-null (`RAISE EXCEPTION 'Not authenticated'` otherwise).
  2. Deletes `FROM auth.users WHERE id = v_uid;` which cascades cleanly to `profiles`, `projects`, `activities`, `time_sessions`, `daily_notes`, `saved_reports`, `reminders`, and `sync_metadata`.
  3. Granted exclusively to `authenticated` role; revoked from `anon` and `public`.
