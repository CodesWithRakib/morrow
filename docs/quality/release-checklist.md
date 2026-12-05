# Release Checklist (Android Beta & Production): Morrow

- [ ] Verify `app.config.ts` separates `development`, `staging`, and `production` Android package IDs / app names (`com.morrow.app.dev`, `.staging`, `com.morrow.app`).
- [ ] Verify `eas.json` profiles (`development`, `preview`, `production`) build cleanly with Android App Bundle (`aab`) for production and APK for internal testing.
- [ ] Verify adaptive Android app icon (`foreground`, `monochrome`, warm canvas/olive background) and splash screen assets exist and render crisply.
- [ ] Apply Supabase migrations (`0001_initial_schema.sql`, `0002_rls_and_functions.sql`) to target Supabase project.
- [ ] Populate environment secrets in EAS Secrets (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SENTRY_DSN`).
- [ ] Run full automated test suite (`typecheck`, `lint`, `jest`) and Maestro E2E on physical Android device / emulator.
- [ ] Verify Privacy Policy & Data Deletion disclosures match Google Play Data Safety declarations.
