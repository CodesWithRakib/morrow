import * as fs from 'fs';
import * as path from 'path';

function collectFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, acc);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name) && !full.includes('__tests__')) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Security & Isolation Guardrails', () => {
  const root = path.resolve(__dirname, '../../..');

  test('client bundle contains zero service_role keys or EXPO_PUBLIC service credentials', () => {
    const files = [
      ...collectFiles(path.join(root, 'src')),
      ...collectFiles(path.join(root, 'app')),
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
      expect(content).not.toMatch(/EXPO_PUBLIC_.*SERVICE_ROLE/);
    }
  });

  test('Supabase migrations enable and force RLS with SELECT/INSERT/UPDATE/DELETE policies for all user tables', () => {
    const rlsSql = fs.readFileSync(
      path.join(root, 'supabase/migrations/0002_rls_and_functions.sql'),
      'utf8'
    );

    const requiredTables = [
      'profiles',
      'projects',
      'activities',
      'time_sessions',
      'daily_notes',
      'saved_reports',
      'reminders',
      'sync_metadata',
    ];

    for (const tbl of requiredTables) {
      expect(rlsSql).toContain(tbl);
    }
    expect(rlsSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(rlsSql).toContain('FORCE ROW LEVEL SECURITY');
    expect(rlsSql).toContain('FOR SELECT USING');
    expect(rlsSql).toContain('FOR INSERT WITH CHECK');
    expect(rlsSql).toContain('FOR UPDATE USING');
    expect(rlsSql).toContain('FOR DELETE USING');
    expect(rlsSql).toContain('delete_own_account');
  });

  test('Supabase Work Memory migrations (0003 & 0004) enforce schema, RLS, immutability, ownership, and cleanup order', () => {
    const schemaSql = fs.readFileSync(
      path.join(root, 'supabase/migrations/0003_work_memory_schema.sql'),
      'utf8'
    );
    const rlsSql = fs.readFileSync(
      path.join(root, 'supabase/migrations/0004_work_memory_rls_and_functions.sql'),
      'utf8'
    );

    const workMemoryTables = [
      'memory_sources',
      'memory_items',
      'memory_relations',
      'ai_artifacts',
    ];

    for (const tbl of workMemoryTables) {
      expect(schemaSql).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
      expect(rlsSql).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`);
      expect(rlsSql).toContain(`ALTER TABLE public.${tbl} FORCE ROW LEVEL SECURITY`);
      expect(rlsSql).toContain(`ON public.${tbl} FOR SELECT TO authenticated`);
      expect(rlsSql).toContain(`ON public.${tbl} FOR INSERT TO authenticated`);
      expect(rlsSql).toContain(`ON public.${tbl} FOR UPDATE TO authenticated`);
      expect(rlsSql).toContain(`ON public.${tbl} FOR DELETE TO authenticated`);
      expect(rlsSql).toContain(`prevent_${tbl}_user_id_mutation`);
    }

    // ai_usage_daily belongs to Phase 4 AI Gateway migration, not MOR-003
    expect(schemaSql).not.toContain('CREATE TABLE IF NOT EXISTS public.ai_usage_daily');

    // Constraints & immutability/ownership triggers
    expect(schemaSql).toContain('idx_memory_sources_user_dedup');
    expect(schemaSql).toContain('chk_memory_items_kind_status');
    expect(schemaSql).toContain('chk_memory_items_resolved_at');
    expect(schemaSql).toContain('chk_memory_relations_target_xor');
    expect(schemaSql).toContain('chk_memory_relations_no_self_loop');
    expect(schemaSql).toContain('idx_memory_items_fts_gin');

    expect(rlsSql).toContain('prevent_user_id_mutation');
    expect(rlsSql).toContain('prevent_memory_source_raw_text_mutation');
    expect(rlsSql).toContain('validate_memory_source_ownership');
    expect(rlsSql).toContain('validate_memory_item_ownership');
    expect(rlsSql).toContain('validate_memory_relation_ownership');
    expect(rlsSql).toContain('validate_ai_artifact_ownership');
    expect(rlsSql).toContain('FROM PUBLIC, anon');
    expect(rlsSql).toContain('GRANT SELECT, INSERT, UPDATE ON public.memory_sources');

    // delete_own_account() removes Work Memory rows before legacy projects/activities
    const deleteFnStart = rlsSql.indexOf('CREATE OR REPLACE FUNCTION public.delete_own_account()');
    expect(deleteFnStart).toBeGreaterThan(-1);
    const deleteFnBody = rlsSql.slice(deleteFnStart);
    expect(deleteFnBody.indexOf('DELETE FROM public.ai_artifacts')).toBeLessThan(
      deleteFnBody.indexOf('DELETE FROM public.activities')
    );
    expect(deleteFnBody.indexOf('DELETE FROM public.memory_relations')).toBeLessThan(
      deleteFnBody.indexOf('DELETE FROM public.memory_items')
    );
    expect(deleteFnBody.indexOf('DELETE FROM public.memory_items')).toBeLessThan(
      deleteFnBody.indexOf('DELETE FROM public.memory_sources')
    );
    expect(deleteFnBody.indexOf('DELETE FROM public.memory_sources')).toBeLessThan(
      deleteFnBody.indexOf('DELETE FROM public.projects')
    );
  });
});
