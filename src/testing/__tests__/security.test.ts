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
});
