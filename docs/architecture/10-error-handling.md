# 10 — Error Handling & Observability: Morrow

## 1. Typed Application Error Taxonomy

All domain, storage, network, and auth errors map to a deterministic `AppError` structure (`src/shared/types/errors.ts`):

```ts
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_EMAIL_NOT_VERIFIED'
  | 'AUTH_SESSION_EXPIRED'
  | 'AUTH_NOT_CONFIGURED'
  | 'ACTIVE_TIMER_EXISTS'
  | 'SESSION_OVERLAP_DETECTED'
  | 'RECORD_NOT_FOUND'
  | 'PROJECT_HAS_HISTORY'
  | 'SYNC_CONFLICT'
  | 'NETWORK_UNAVAILABLE'
  | 'STORAGE_ERROR'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN_ERROR';
```

---

## 2. Error Boundaries & UI Recovery

1. **Root Error Boundary (`src/shared/components/AppErrorBoundary.tsx`):** Catches unexpected React render crashes, logs sanitized metadata, and offers a calm `"Reload Morrow"` recovery screen.
2. **Screen-Level `ErrorState`:** Every query-backed screen handles `isError` with a calm explanation and `"Try again"` CTA—never blank screens or unhandled promise rejections.
3. **Form Validation:** React Hook Form + Zod surfaces field-level errors directly below inputs with `accessibilityLiveRegion="polite"`.
4. **Silent Failure Prohibition:** Repository writes, sync attempts, exports, and permission checks always return typed `Result` or throw typed `AppError` surfaced via Toast or inline alert.

---

## 3. Crash Monitoring & Logging

- **Sentry Integration (`@sentry/react-native` optional/guarded):** Configured via `EXPO_PUBLIC_SENTRY_DSN`; initializes cleanly in staging/production builds when DSN is present, no-ops safely in local/test runs without DSN.
- **Scrubbing Hook (`beforeSend`):** Strips `email`, `password`, `token`, `description`, and `daily_notes` text payloads so user work journals remain strictly private.
