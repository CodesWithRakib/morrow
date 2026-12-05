# Acceptance Criteria & Definition of Done: Morrow

Every screen and core capability must satisfy the following before phase completion:

1. **Screen Completeness (24/24):** All 24 screens exist as functional routes/modals with real navigation, safe-area padding, keyboard awareness, and Light + Dark theme support.
2. **Zero Fake Data / Zero Dead Controls:** No hardcoded mock arrays in production UI; every button performs a real action or displays an explicit, honest state.
3. **Offline First:** Creating projects, capturing quick notes, running/pausing/stopping timers, logging manual time, writing reflections, browsing Journal/Calendar, and generating reports all succeed with airplane mode enabled.
4. **Data Integrity:** Overlapping sessions never inflate totals; archived projects keep historical activities linked; deletes use soft-delete tombstones with confirmation/undo.
5. **Verification Gate:** `npm run typecheck`, `npm run lint`, and `npm test` pass cleanly after every phase.
