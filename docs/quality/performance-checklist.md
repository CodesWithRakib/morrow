# Performance Checklist: Morrow

- [x] SQLite composite indexes created for `(user_id, activity_date DESC)`, `(user_id, project_id)`, `(user_id, status, updated_at DESC)`, and `(user_id, status, next_retry_at)`.
- [x] Journal timeline paginates (`LIMIT 30 OFFSET ...` + `Load earlier entries`) instead of loading unbounded history into memory.
- [x] Active timer display ticks only while timer detail / Today card is mounted; 0 background timers running when inactive.
- [x] Debounced autosave (`500ms`) on Daily Reflection avoids redundant SQLite writes per keystroke.
- [x] Animations respect `useReducedMotionPreference()` and use lightweight press/modal feedback.
- [x] SVG illustrations use lightweight paths without heavy blur filters.
