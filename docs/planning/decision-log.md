# Architectural Decision Log (ADR Summary): Morrow

| ADR | Decision | Rationale |
|---|---|---|
| **ADR-01** | Use **Expo SDK 58** with **Expo Router** and **TypeScript strict mode** | Latest stable Expo release (React Native 0.88 / React 19), first-class Android/iOS support, clean file-based routing. |
| **ADR-02** | Store all tracked durations in **`time_sessions`** (both `timer` and `manual`) | Single unified source of truth prevents discrepancies or double-counting between `activities` and `time_sessions`. |
| **ADR-03** | Use **local SQLite (`expo-sqlite`) + Durable Outbox** rather than direct cloud-only mutations | Guarantees <16ms capture latency and 100% offline reliability on mobile networks. |
| **ADR-04** | Use **Geist Sans** (`@expo-google-fonts/geist`) + `tabular-nums` | Matches Morrow's Warm Editorial aesthetic while keeping numerical timers and reports aligned. |
| **ADR-05** | Build custom **SVG illustrations** in `react-native-svg` themed dynamically | Avoids raster bloat, adapts natively to Light/Dark themes, and reinforces Morrow's unique editorial brand. |
| **ADR-06** | Deterministic report engine separated from React (`src/domain/services/reportGenerator.ts`) | Guarantees 100% testable, zero-fabrication reports before any future AI rewriting phase. |
| **ADR-07** | Enforce single active timer via domain guard AND SQLite/Postgres partial unique index | Prevents race conditions or duplicate active timers at both application and database layers. |
