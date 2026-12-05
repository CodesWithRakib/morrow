-- Reproducible PostgreSQL 18 security, constraint & RLS verification test suite for MOR-003.
-- Executed against an isolated PostgreSQL instance after loading:
--   0001_initial_schema.sql -> 0002_rls_and_functions.sql -> 0003_work_memory_schema.sql -> 0004_work_memory_rls_and_functions.sql

\set ON_ERROR_STOP on

-- Ensure non-privileged roles exist and minimal permissions match Supabase auth schema behavior
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.projects,
  public.activities,
  public.time_sessions,
  public.daily_notes,
  public.saved_reports,
  public.reminders,
  public.sync_metadata
TO authenticated;

-- Seed two isolated users via auth.users (triggers handle_new_user -> public.profiles)
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('11111111-1111-4111-8111-111111111111', 'alice@example.com', '{"display_name":"Alice"}'),
  ('22222222-2222-4222-8222-222222222222', 'bob@example.com', '{"display_name":"Bob"}');

-- Seed baseline projects, activities, time_sessions, daily_notes for both Alice and Bob
INSERT INTO public.projects (id, user_id, name, description, project_type, color, status) VALUES
  ('aaaaaaaa-0001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Alice Project', 'desc', 'client', 'olive', 'active'),
  ('bbbbbbbb-0001-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'Bob Project', 'desc', 'product', 'slate', 'active');

INSERT INTO public.activities (id, user_id, project_id, title, description, activity_date, status, source) VALUES
  ('aaaaaaaa-0002-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0001-4000-8000-000000000001', 'Alice Act', '', '2026-12-05', 'completed', 'manual'),
  ('bbbbbbbb-0002-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-0001-4000-8000-000000000001', 'Bob Act', '', '2026-12-05', 'completed', 'manual');

INSERT INTO public.time_sessions (id, user_id, activity_id, source, status, started_at, ended_at, duration_seconds) VALUES
  ('aaaaaaaa-0003-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0002-4000-8000-000000000002', 'manual', 'completed', now() - interval '1 hour', now(), 3600),
  ('bbbbbbbb-0003-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-0002-4000-8000-000000000002', 'manual', 'completed', now() - interval '1 hour', now(), 3600);

INSERT INTO public.daily_notes (id, user_id, note_date, general_note) VALUES
  ('aaaaaaaa-0004-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', '2026-12-05', 'Alice daily note'),
  ('bbbbbbbb-0004-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222', '2026-12-05', 'Bob daily note');

-- Test 1: Verify RLS ENABLED and FORCED on all 4 new tables
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('memory_sources', 'memory_items', 'memory_relations', 'ai_artifacts')
    AND c.relrowsecurity = true
    AND c.relforcerowsecurity = true;

  IF v_count <> 4 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: Expected 4 tables with ENABLE+FORCE RLS, found %', v_count;
  END IF;
END $$;

-- Test 2: Authenticated User A & User B valid inserts
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.memory_sources (id, user_id, project_id, source_type, external_id, raw_text, captured_at)
  VALUES ('aaaaaaaa-1001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0001-4000-8000-000000000001', 'manual', 'ext-alice-1', 'Initial raw text provenance', now());

  INSERT INTO public.memory_items (id, user_id, project_id, activity_id, time_session_id, daily_note_id, source_id, kind, title, body, status, memory_date, occurred_at)
  VALUES
    ('aaaaaaaa-2001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0001-4000-8000-000000000001', 'aaaaaaaa-0002-4000-8000-000000000002', 'aaaaaaaa-0003-4000-8000-000000000003', 'aaaaaaaa-0004-4000-8000-000000000004', 'aaaaaaaa-1001-4000-8000-000000000001', 'decision', 'Use Postgres RLS', 'Decision body', 'active', '2026-12-05', now()),
    ('aaaaaaaa-2002-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0001-4000-8000-000000000001', NULL, NULL, NULL, NULL, 'blocker', 'Token expiry bug', 'Blocker body', 'active', '2026-12-05', now());

  INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type, note)
  VALUES ('aaaaaaaa-3001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-2001-4000-8000-000000000001', 'aaaaaaaa-2002-4000-8000-000000000002', 'relates_to', 'Linked security fix');

  INSERT INTO public.ai_artifacts (id, user_id, project_id, artifact_type, title, content, source_snapshot_at, provider, model)
  VALUES ('aaaaaaaa-4001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0001-4000-8000-000000000001', 'project_summary', 'Alice Summary', 'Summary body text', now(), 'gemini', 'gemini-2.5-flash');

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.memory_sources (id, user_id, project_id, source_type, external_id, raw_text, captured_at)
  VALUES ('bbbbbbbb-1001-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-0001-4000-8000-000000000001', 'manual', 'ext-bob-1', 'Bob raw text', now());

  INSERT INTO public.memory_items (id, user_id, project_id, source_id, kind, title, body, status, memory_date, occurred_at)
  VALUES ('bbbbbbbb-2001-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-0001-4000-8000-000000000001', 'bbbbbbbb-1001-4000-8000-000000000001', 'note', 'Bob Note', 'Bob private note', 'active', '2026-12-05', now());

  INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_activity_id, relation_type)
  VALUES ('bbbbbbbb-3001-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-2001-4000-8000-000000000001', 'bbbbbbbb-0002-4000-8000-000000000002', 'evidences');

  INSERT INTO public.ai_artifacts (id, user_id, project_id, artifact_type, title, content, source_snapshot_at)
  VALUES ('bbbbbbbb-4001-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-0001-4000-8000-000000000001', 'ask_answer', 'Bob Answer', 'Bob answer content', now());
END $$;

-- Test 3 & 4 & 5: User B cannot SELECT, INSERT-spoof, or UPDATE User A rows across all 4 tables
DO $$
DECLARE
  v_cnt integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
  SET LOCAL ROLE authenticated;

  SELECT (SELECT count(*) FROM public.memory_sources WHERE user_id <> '22222222-2222-4222-8222-222222222222')
       + (SELECT count(*) FROM public.memory_items WHERE user_id <> '22222222-2222-4222-8222-222222222222')
       + (SELECT count(*) FROM public.memory_relations WHERE user_id <> '22222222-2222-4222-8222-222222222222')
       + (SELECT count(*) FROM public.ai_artifacts WHERE user_id <> '22222222-2222-4222-8222-222222222222')
  INTO v_cnt;

  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'TEST 3 FAILED: User B saw % cross-user rows', v_cnt;
  END IF;

  -- Spoof INSERT as Alice while authenticated as Bob
  BEGIN
    INSERT INTO public.memory_items (id, user_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-0001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'note', 'Spoof', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 4 FAILED: Cross-user INSERT succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.memory_sources (id, user_id, source_type, raw_text, captured_at)
    VALUES ('cccccccc-0002-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'manual', 'spoof', now());
    RAISE EXCEPTION 'TEST 4b FAILED: Cross-user source INSERT succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.ai_artifacts (id, user_id, artifact_type, title, content, source_snapshot_at)
    VALUES ('cccccccc-0003-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'project_summary', 'Spoof', 'Body', now());
    RAISE EXCEPTION 'TEST 4c FAILED: Cross-user ai_artifact INSERT succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  UPDATE public.memory_items SET title = 'Hacked' WHERE id = 'aaaaaaaa-2001-4000-8000-000000000001';
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'TEST 5 FAILED: User B updated Alice row';
  END IF;
END $$;

-- Test 6: anon role is denied SELECT/INSERT/UPDATE/DELETE
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  SET LOCAL ROLE anon;

  BEGIN
    PERFORM 1 FROM public.memory_items LIMIT 1;
    RAISE EXCEPTION 'TEST 6 FAILED: anon SELECT succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM 1 FROM public.memory_sources LIMIT 1;
    RAISE EXCEPTION 'TEST 6b FAILED: anon SELECT on memory_sources succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.ai_artifacts (id, user_id, artifact_type, title, content, source_snapshot_at)
    VALUES ('cccccccc-0004-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'project_summary', 'Anon', 'Body', now());
    RAISE EXCEPTION 'TEST 6c FAILED: anon INSERT succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- Test 7-11: Cross-user FK ownership triggers across all 4 tables (INSERT & UPDATE)
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  -- 7a: memory_sources referencing Bob's project
  BEGIN
    INSERT INTO public.memory_sources (id, user_id, project_id, source_type, raw_text, captured_at)
    VALUES ('cccccccc-1001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0001-4000-8000-000000000001', 'manual', 'x', now());
    RAISE EXCEPTION 'TEST 7a FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 7b: memory_items referencing Bob's project_id
  BEGIN
    INSERT INTO public.memory_items (id, user_id, project_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-2001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0001-4000-8000-000000000001', 'note', 'X', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 7b FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 8a: memory_items referencing Bob's activity_id
  BEGIN
    INSERT INTO public.memory_items (id, user_id, activity_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-2002-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0002-4000-8000-000000000002', 'note', 'X', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 8a FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 8b: memory_items referencing Bob's time_session_id
  BEGIN
    INSERT INTO public.memory_items (id, user_id, time_session_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-2003-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0003-4000-8000-000000000003', 'note', 'X', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 8b FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 8c: memory_items referencing Bob's daily_note_id
  BEGIN
    INSERT INTO public.memory_items (id, user_id, daily_note_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-2004-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0004-4000-8000-000000000004', 'note', 'X', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 8c FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 8d: memory_items referencing Bob's source_id
  BEGIN
    INSERT INTO public.memory_items (id, user_id, source_id, kind, title, memory_date, occurred_at)
    VALUES ('cccccccc-2005-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-1001-4000-8000-000000000001', 'note', 'X', '2026-12-05', now());
    RAISE EXCEPTION 'TEST 8d FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 9: UPDATE existing memory_item to point to Bob's project_id
  BEGIN
    UPDATE public.memory_items
    SET project_id = 'bbbbbbbb-0001-4000-8000-000000000001'
    WHERE id = 'aaaaaaaa-2001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 9 FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 10a: memory_relations referencing Bob's to_memory_id
  BEGIN
    INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type)
    VALUES ('cccccccc-3001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-2001-4000-8000-000000000001', 'bbbbbbbb-2001-4000-8000-000000000001', 'relates_to');
    RAISE EXCEPTION 'TEST 10a FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 10b: memory_relations referencing Bob's from_memory_id
  BEGIN
    INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type)
    VALUES ('cccccccc-3002-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-2001-4000-8000-000000000001', 'aaaaaaaa-2001-4000-8000-000000000001', 'relates_to');
    RAISE EXCEPTION 'TEST 10b FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 10c: memory_relations referencing Bob's to_activity_id
  BEGIN
    INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_activity_id, relation_type)
    VALUES ('cccccccc-3003-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-2001-4000-8000-000000000001', 'bbbbbbbb-0002-4000-8000-000000000002', 'relates_to');
    RAISE EXCEPTION 'TEST 10c FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;

  -- 11: ai_artifacts referencing Bob's project_id
  BEGIN
    INSERT INTO public.ai_artifacts (id, user_id, project_id, artifact_type, title, content, source_snapshot_at)
    VALUES ('cccccccc-4001-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-0001-4000-8000-000000000001', 'project_summary', 'X', 'Body', now());
    RAISE EXCEPTION 'TEST 11 FAILED';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'CROSS_USER_REFERENCE:%' THEN RAISE; END IF;
  END;
END $$;

-- Test 12: memory_sources.raw_text immutability + soft delete works
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  BEGIN
    UPDATE public.memory_sources
    SET raw_text = 'Tampered provenance'
    WHERE id = 'aaaaaaaa-1001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 12 FAILED: raw_text mutation succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'MEMORY_SOURCE_IMMUTABLE:%' THEN RAISE; END IF;
  END;

  -- Soft delete preserving raw_text must succeed
  UPDATE public.memory_sources
  SET deleted_at = now(), version = 2
  WHERE id = 'aaaaaaaa-1001-4000-8000-000000000001';

  -- Restore deleted_at = NULL for subsequent delete_own_account verification
  UPDATE public.memory_sources
  SET deleted_at = NULL, version = 3
  WHERE id = 'aaaaaaaa-1001-4000-8000-000000000001';
END $$;

-- Test 13: user_id mutation blocked by prevent_user_id_mutation()
DO $$
BEGIN
  BEGIN
    UPDATE public.memory_items
    SET user_id = '22222222-2222-4222-8222-222222222222'
    WHERE id = 'aaaaaaaa-2001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 13 FAILED: user_id mutation succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'USER_ID_IMMUTABLE:%' THEN RAISE; END IF;
  END;
END $$;

-- Test 14: Direct physical DELETE by authenticated user is denied on all 4 Work Memory tables
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  BEGIN
    DELETE FROM public.memory_sources WHERE id = 'aaaaaaaa-1001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 14a FAILED: authenticated physical DELETE on memory_sources succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.memory_items WHERE id = 'aaaaaaaa-2001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 14b FAILED: authenticated physical DELETE on memory_items succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.memory_relations WHERE id = 'aaaaaaaa-3001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 14c FAILED: authenticated physical DELETE on memory_relations succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.ai_artifacts WHERE id = 'aaaaaaaa-4001-4000-8000-000000000001';
    RAISE EXCEPTION 'TEST 14d FAILED: authenticated physical DELETE on ai_artifacts succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- Test 15: Schema CHECK constraints & dedup index checks
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  -- Self-loop rejected
  BEGIN
    INSERT INTO public.memory_relations (id, user_id, from_memory_id, to_memory_id, relation_type)
    VALUES ('cccccccc-3010-4000-8000-000000000010', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-2001-4000-8000-000000000001', 'aaaaaaaa-2001-4000-8000-000000000001', 'relates_to');
    RAISE EXCEPTION 'TEST 15a FAILED: self-loop succeeded';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Invalid kind/status combo rejected
  BEGIN
    INSERT INTO public.memory_items (id, user_id, kind, title, status, resolved_at, memory_date, occurred_at)
    VALUES ('cccccccc-2010-4000-8000-000000000010', '11111111-1111-4111-8111-111111111111', 'blocker', 'Bad status', 'completed', now(), '2026-12-05', now());
    RAISE EXCEPTION 'TEST 15b FAILED: invalid kind/status succeeded';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Duplicate active (user_id, source_type, external_id) rejected
  BEGIN
    INSERT INTO public.memory_sources (id, user_id, source_type, external_id, raw_text, captured_at)
    VALUES ('cccccccc-1010-4000-8000-000000000010', '11111111-1111-4111-8111-111111111111', 'manual', 'ext-alice-1', 'dup', now());
    RAISE EXCEPTION 'TEST 15c FAILED: duplicate external_id succeeded';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;

-- Test 16: delete_own_account() removes all User A data cleanly & preserves User B intact
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  SET LOCAL ROLE authenticated;

  PERFORM public.delete_own_account();
END $$;

DO $$
DECLARE
  v_alice_total integer;
  v_bob_total integer;
BEGIN
  SELECT
    (SELECT count(*) FROM auth.users WHERE id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.projects WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.activities WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.time_sessions WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.daily_notes WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.memory_sources WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.memory_items WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.memory_relations WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT count(*) FROM public.ai_artifacts WHERE user_id = '11111111-1111-4111-8111-111111111111')
  INTO v_alice_total;

  IF v_alice_total <> 0 THEN
    RAISE EXCEPTION 'TEST 16a FAILED: Alice still has % residual records after delete_own_account()', v_alice_total;
  END IF;

  SELECT
    (SELECT count(*) FROM auth.users WHERE id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.profiles WHERE id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.projects WHERE user_id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.memory_sources WHERE user_id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.memory_items WHERE user_id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.memory_relations WHERE user_id = '22222222-2222-4222-8222-222222222222')
    + (SELECT count(*) FROM public.ai_artifacts WHERE user_id = '22222222-2222-4222-8222-222222222222')
  INTO v_bob_total;

  IF v_bob_total <> 7 THEN
    RAISE EXCEPTION 'TEST 16b FAILED: Expected 7 intact records for Bob, found %', v_bob_total;
  END IF;
END $$;

-- Test 17: Unauthenticated / NULL uid delete_own_account() rejected
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.delete_own_account();
    RAISE EXCEPTION 'TEST 17 FAILED: NULL auth.uid() delete_own_account succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'AUTH_SESSION_EXPIRED:%' THEN RAISE; END IF;
  END;
END $$;

\echo 'ALL MOR-003 POSTGRESQL 18 SECURITY & RLS TESTS PASSED'
