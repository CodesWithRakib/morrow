-- ============================================================================
-- Morrow Row Level Security Policies, Triggers, and RPC Functions
-- ============================================================================

-- 1. Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'projects',
    'activities',
    'time_sessions',
    'daily_notes',
    'saved_reports',
    'reminders',
    'sync_metadata'
  ]
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
       CREATE TRIGGER trg_%I_updated_at
         BEFORE UPDATE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t, t, t
    );
  END LOOP;
END;
$$;

-- 2. Auto-seed profile on new auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
      NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
      'Morrow User'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Prevent hard deletion of projects with existing activity history
CREATE OR REPLACE FUNCTION public.prevent_project_hard_delete_with_history()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.activities WHERE project_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'PROJECT_HAS_HISTORY: Archive project instead of deleting';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_project_hard_delete ON public.projects;
CREATE TRIGGER trg_prevent_project_hard_delete
  BEFORE DELETE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.prevent_project_hard_delete_with_history();

-- 4. Enable & Force RLS across ALL user-owned tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
CREATE POLICY profiles_delete_own ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- Apply standard user_id RLS to all remaining user tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'projects',
    'activities',
    'time_sessions',
    'daily_notes',
    'saved_reports',
    'reminders',
    'sync_metadata'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_select_own ON public.%I FOR SELECT USING (auth.uid() = user_id);',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_insert_own ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_insert_own ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_update_own ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_update_own ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_delete_own ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_delete_own ON public.%I FOR DELETE USING (auth.uid() = user_id);',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- 5. Account deletion RPC (authenticated user deletes own account & cascading records)
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_SESSION_EXPIRED: Authentication required';
  END IF;

  -- Clear activities first so project history trigger never blocks full account deletion
  DELETE FROM public.time_sessions WHERE user_id = v_uid;
  DELETE FROM public.activities WHERE user_id = v_uid;
  DELETE FROM public.projects WHERE user_id = v_uid;
  DELETE FROM public.daily_notes WHERE user_id = v_uid;
  DELETE FROM public.saved_reports WHERE user_id = v_uid;
  DELETE FROM public.reminders WHERE user_id = v_uid;
  DELETE FROM public.sync_metadata WHERE user_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
