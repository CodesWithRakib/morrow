-- Morrow Supabase Migration 0004: Work Memory RLS, Ownership Integrity & Account Deletion
-- Phase 1 / MOR-003: Enforces strict row isolation, immutable provenance, cross-user FK checks,
-- soft-delete-only client privileges, and complete delete_own_account() cascade cleanup.

-- 1. updated_at triggers (reusing public.set_updated_at() from 0002)
DROP TRIGGER IF EXISTS set_memory_sources_updated_at ON public.memory_sources;
CREATE TRIGGER set_memory_sources_updated_at
  BEFORE UPDATE ON public.memory_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_memory_items_updated_at ON public.memory_items;
CREATE TRIGGER set_memory_items_updated_at
  BEFORE UPDATE ON public.memory_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_memory_relations_updated_at ON public.memory_relations;
CREATE TRIGGER set_memory_relations_updated_at
  BEFORE UPDATE ON public.memory_relations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_ai_artifacts_updated_at ON public.ai_artifacts;
CREATE TRIGGER set_ai_artifacts_updated_at
  BEFORE UPDATE ON public.ai_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Prevent user_id ownership reassignment on existing rows
CREATE OR REPLACE FUNCTION public.prevent_user_id_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'USER_ID_IMMUTABLE: Cannot reassign record ownership';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_memory_sources_user_id_mutation ON public.memory_sources;
CREATE TRIGGER prevent_memory_sources_user_id_mutation
  BEFORE UPDATE ON public.memory_sources
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_id_mutation();

DROP TRIGGER IF EXISTS prevent_memory_items_user_id_mutation ON public.memory_items;
CREATE TRIGGER prevent_memory_items_user_id_mutation
  BEFORE UPDATE ON public.memory_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_id_mutation();

DROP TRIGGER IF EXISTS prevent_memory_relations_user_id_mutation ON public.memory_relations;
CREATE TRIGGER prevent_memory_relations_user_id_mutation
  BEFORE UPDATE ON public.memory_relations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_id_mutation();

DROP TRIGGER IF EXISTS prevent_ai_artifacts_user_id_mutation ON public.ai_artifacts;
CREATE TRIGGER prevent_ai_artifacts_user_id_mutation
  BEFORE UPDATE ON public.ai_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_id_mutation();

-- 3. Immutable source provenance: memory_sources.raw_text cannot be altered after creation
CREATE OR REPLACE FUNCTION public.prevent_memory_source_raw_text_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.raw_text IS DISTINCT FROM OLD.raw_text THEN
    RAISE EXCEPTION 'MEMORY_SOURCE_IMMUTABLE: raw_text provenance cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_memory_sources_raw_text_mutation ON public.memory_sources;
CREATE TRIGGER prevent_memory_sources_raw_text_mutation
  BEFORE UPDATE ON public.memory_sources
  FOR EACH ROW EXECUTE FUNCTION public.prevent_memory_source_raw_text_mutation();

-- 4. Cross-user FK ownership integrity triggers (INSERT and UPDATE)
CREATE OR REPLACE FUNCTION public.validate_memory_source_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = NEW.project_id AND p.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: project_id belongs to another user';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_memory_sources_ownership ON public.memory_sources;
CREATE TRIGGER trg_memory_sources_ownership
  BEFORE INSERT OR UPDATE ON public.memory_sources
  FOR EACH ROW EXECUTE FUNCTION public.validate_memory_source_ownership();

CREATE OR REPLACE FUNCTION public.validate_memory_item_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = NEW.project_id AND p.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: project_id belongs to another user';
  END IF;

  IF NEW.activity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.activities a
    WHERE a.id = NEW.activity_id AND a.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: activity_id belongs to another user';
  END IF;

  IF NEW.time_session_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.time_sessions ts
    WHERE ts.id = NEW.time_session_id AND ts.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: time_session_id belongs to another user';
  END IF;

  IF NEW.daily_note_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.daily_notes dn
    WHERE dn.id = NEW.daily_note_id AND dn.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: daily_note_id belongs to another user';
  END IF;

  IF NEW.source_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memory_sources ms
    WHERE ms.id = NEW.source_id AND ms.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: source_id belongs to another user';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_memory_items_ownership ON public.memory_items;
CREATE TRIGGER trg_memory_items_ownership
  BEFORE INSERT OR UPDATE ON public.memory_items
  FOR EACH ROW EXECUTE FUNCTION public.validate_memory_item_ownership();

CREATE OR REPLACE FUNCTION public.validate_memory_relation_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.memory_items m
    WHERE m.id = NEW.from_memory_id AND m.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: from_memory_id belongs to another user';
  END IF;

  IF NEW.to_memory_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memory_items m
    WHERE m.id = NEW.to_memory_id AND m.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: to_memory_id belongs to another user';
  END IF;

  IF NEW.to_activity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.activities a
    WHERE a.id = NEW.to_activity_id AND a.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: to_activity_id belongs to another user';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_memory_relations_ownership ON public.memory_relations;
CREATE TRIGGER trg_memory_relations_ownership
  BEFORE INSERT OR UPDATE ON public.memory_relations
  FOR EACH ROW EXECUTE FUNCTION public.validate_memory_relation_ownership();

CREATE OR REPLACE FUNCTION public.validate_ai_artifact_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = NEW.project_id AND p.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'CROSS_USER_REFERENCE: project_id belongs to another user';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_artifacts_ownership ON public.ai_artifacts;
CREATE TRIGGER trg_ai_artifacts_ownership
  BEFORE INSERT OR UPDATE ON public.ai_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_ai_artifact_ownership();

-- 5. Enable & FORCE Row Level Security + Soft-delete-only client privileges
ALTER TABLE public.memory_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_sources FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memory_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_relations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_artifacts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.memory_sources, public.memory_items, public.memory_relations, public.ai_artifacts
  FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON public.memory_sources, public.memory_items, public.memory_relations, public.ai_artifacts
  TO authenticated;

-- memory_sources policies (soft delete via UPDATE deleted_at; physical client DELETE denied)
DROP POLICY IF EXISTS "memory_sources_select_own" ON public.memory_sources;
CREATE POLICY "memory_sources_select_own"
  ON public.memory_sources FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_sources_insert_own" ON public.memory_sources;
CREATE POLICY "memory_sources_insert_own"
  ON public.memory_sources FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_sources_update_own" ON public.memory_sources;
CREATE POLICY "memory_sources_update_own"
  ON public.memory_sources FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_sources_delete_deny" ON public.memory_sources;
CREATE POLICY "memory_sources_delete_deny"
  ON public.memory_sources FOR DELETE TO authenticated
  USING (false);

-- memory_items policies
DROP POLICY IF EXISTS "memory_items_select_own" ON public.memory_items;
CREATE POLICY "memory_items_select_own"
  ON public.memory_items FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_items_insert_own" ON public.memory_items;
CREATE POLICY "memory_items_insert_own"
  ON public.memory_items FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_items_update_own" ON public.memory_items;
CREATE POLICY "memory_items_update_own"
  ON public.memory_items FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_items_delete_deny" ON public.memory_items;
CREATE POLICY "memory_items_delete_deny"
  ON public.memory_items FOR DELETE TO authenticated
  USING (false);

-- memory_relations policies
DROP POLICY IF EXISTS "memory_relations_select_own" ON public.memory_relations;
CREATE POLICY "memory_relations_select_own"
  ON public.memory_relations FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_relations_insert_own" ON public.memory_relations;
CREATE POLICY "memory_relations_insert_own"
  ON public.memory_relations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_relations_update_own" ON public.memory_relations;
CREATE POLICY "memory_relations_update_own"
  ON public.memory_relations FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "memory_relations_delete_deny" ON public.memory_relations;
CREATE POLICY "memory_relations_delete_deny"
  ON public.memory_relations FOR DELETE TO authenticated
  USING (false);

-- ai_artifacts policies
DROP POLICY IF EXISTS "ai_artifacts_select_own" ON public.ai_artifacts;
CREATE POLICY "ai_artifacts_select_own"
  ON public.ai_artifacts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "ai_artifacts_insert_own" ON public.ai_artifacts;
CREATE POLICY "ai_artifacts_insert_own"
  ON public.ai_artifacts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ai_artifacts_update_own" ON public.ai_artifacts;
CREATE POLICY "ai_artifacts_update_own"
  ON public.ai_artifacts FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ai_artifacts_delete_deny" ON public.ai_artifacts;
CREATE POLICY "ai_artifacts_delete_deny"
  ON public.ai_artifacts FOR DELETE TO authenticated
  USING (false);

-- 6. Update delete_own_account() RPC to cascade-remove all Work Memory records first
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

  -- Remove Work Memory child/provenance records before legacy activities/projects
  DELETE FROM public.ai_artifacts WHERE user_id = v_uid;
  DELETE FROM public.memory_relations WHERE user_id = v_uid;
  DELETE FROM public.memory_items WHERE user_id = v_uid;
  DELETE FROM public.memory_sources WHERE user_id = v_uid;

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
