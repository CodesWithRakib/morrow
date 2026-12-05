# Detailed Task Breakdown: Morrow

1. **T01 (Phase 0):** Inspect environment, verify Expo SDK 58 dependencies, author all `/docs` files & root engineering guides.
2. **T02 (Phase 1):** Initialize Expo SDK 58 app in workspace, install verified packages (`expo-router`, `expo-sqlite`, `expo-secure-store`, `expo-notifications`, `expo-haptics`, `expo-sharing`, `expo-file-system`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-svg`, `@supabase/supabase-js`, `@tanstack/react-query`, `zustand`, `zod`, `react-hook-form`, `@hookform/resolvers`, `@expo-google-fonts/geist`, `@react-native-community/netinfo`, `@react-native-community/datetimepicker`, `lucide-react-native`).
3. **T03 (Phase 1):** Implement `src/design-system/tokens/`, `theme/`, `typography/`, `illustrations/` (all 10 custom SVG assets), and all reusable UI components + `FloatingDock`.
4. **T04 (Phase 2):** Build `src/infrastructure/supabase/`, `SecureStore` adapter, `src/domain/schemas/`, and Screens 01–04.
5. **T05 (Phase 3):** Build `src/infrastructure/sqlite/` (schema, migrations, repositories), domain overlap/interval services, and Screens 10–16.
6. **T06 (Phase 4):** Build pure `timerEngine.ts`, SQLite timer repository, recovery logic, and Screen 06 + Today active widget.
7. **T07 (Phase 5):** Implement Screens 05, 07, 08, 09, and 21.
8. **T08 (Phase 6):** Implement pure `reportGenerator.ts`, `saved_reports` repository, and Screens 17–20.
9. **T09 (Phase 7):** Implement `sync_outbox`, `syncEngine.ts`, conflict resolution UI, and `supabase/migrations/`.
10. **T10 (Phase 8):** Implement Screens 22–24, `notificationScheduler.ts`, `dataExporter.ts`, and `deleteAccount`.
11. **T11 (Phase 9–10):** Write comprehensive Jest/RNTL test suites, Maestro E2E scripts, `eas.json`, adaptive icon/splash assets, and final verification.
