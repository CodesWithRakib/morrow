# Test Strategy: Morrow

## 1. Testing Pyramid

| Layer | Tools | Scope |
|---|---|---|
| **Unit Tests** | Jest | Timer engine, interval union/no-double-count, overlap detection, Zod schemas, deterministic report generator, date/timezone helpers, outbox backoff & conflict classifier |
| **Integration & Storage Tests** | Jest + Mocked/In-Memory SQLite Driver | Repositories, SQLite migrations, outbox enqueueing, sync worker push/pull/idempotency/conflict preservation |
| **Component & Screen Tests** | Jest + React Native Testing Library (`@testing-library/react-native`) | Design system components, Light/Dark theme switching, CaptureSheet flows, Login/Signup validation, Report Editor |
| **Security & Static Checks** | TypeScript (`tsc --noEmit`), ESLint, Security Test Suite | Strict types, zero hardcoded service-role secrets, RLS policy SQL assertions |
| **End-to-End (Android)** | Maestro (`.maestro/flows/*.yaml`) | Complete 14-step user journey online & offline |

---

## 2. Critical Scenarios Covered by Automated Tests

1. **Timer Engine (`timer-engine.test.ts`):** Start, pause, resume, stop, restart recovery from persisted timestamps, duplicate active timer prevention, backward clock jump clamping, >12h abandoned detection.
2. **Duration & Overlap (`intervals.test.ts`):** Merging overlapping intervals without double-counting, adjacent intervals, manual overlap conflict detection.
3. **Deterministic Reports (`report-generator.test.ts`):** Daily & Weekly totals, empty period honesty, completed vs. in-progress separation, project breakdown sorting, prior-period delta calculation, original vs. edited content preservation.
4. **Offline Sync (`sync-engine.test.ts`):** Outbox ordering, idempotency key preservation, exponential backoff calculation, retry on network recovery, conflict preservation without silent overwrite.
5. **Auth & Validation (`schemas.test.ts`):** Signup/Login/Project/Activity/ManualTime Zod validation rules.
6. **Security (`security.test.ts`):** Verify `supabase/migrations/` enforces RLS on all user tables (`SELECT/INSERT/UPDATE/DELETE`) and verify client bundle (`src/`, `app/`) contains zero service-role keys.
