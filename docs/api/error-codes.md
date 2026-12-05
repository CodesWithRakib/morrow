# Error Codes Reference: Morrow

| Code | HTTP / Source | User-Facing Message | Recovery Action |
|---|---|---|---|
| `VALIDATION_ERROR` | Client (Zod) | Field-specific validation guidance | Highlight invalid field inline |
| `AUTH_INVALID_CREDENTIALS` | Supabase Auth | "Email or password doesn't match our records." | Focus password field |
| `AUTH_EMAIL_NOT_VERIFIED` | Supabase Auth | "Please verify your email address before signing in." | Show resend verification option |
| `AUTH_SESSION_EXPIRED` | Supabase Auth | "Your session expired. Please sign in again." | Route to S03 keeping local data safe |
| `AUTH_NOT_CONFIGURED` | Environment | "Cloud sync isn't configured in this build." | Offer local-only development workspace or setup info |
| `ACTIVE_TIMER_EXISTS` | Domain / SQLite | "A timer is already running. Pause or stop it first." | Offer navigation to Screen 06 |
| `SESSION_OVERLAP_DETECTED` | Domain | "This time overlaps an existing session." | Highlight conflict & require explicit confirmation |
| `RECORD_NOT_FOUND` | SQLite / API | "This item could not be found or was deleted." | Safe back navigation |
| `PROJECT_HAS_HISTORY` | Domain / DB | "Projects with logged activities can be archived, not deleted." | Offer Archive action |
| `SYNC_CONFLICT` | Sync Worker | "A newer version exists on another device." | Store in `sync_conflicts` & prompt user resolution |
| `NETWORK_UNAVAILABLE` | NetInfo / Fetch | "You're offline. Changes are saved on this device." | Queue outbox & retry with backoff |
| `STORAGE_ERROR` | SQLite / SecureStore | "Unable to save locally. Please try again." | Retry & log sanitized diagnostics |
| `PERMISSION_DENIED` | OS Notifications | "Notification permission is turned off in Android settings." | Deep-link to system settings |
