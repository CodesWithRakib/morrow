export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_EMAIL_NOT_VERIFIED'
  | 'AUTH_SESSION_EXPIRED'
  | 'AUTH_NOT_CONFIGURED'
  | 'AUTH_POLICY_CONFLICT'
  | 'ACTIVE_TIMER_EXISTS'
  | 'SESSION_OVERLAP_DETECTED'
  | 'RECORD_NOT_FOUND'
  | 'PROJECT_HAS_HISTORY'
  | 'SYNC_CONFLICT'
  | 'NETWORK_UNAVAILABLE'
  | 'STORAGE_ERROR'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN_ERROR';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppError };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err<T = never>(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>
): Result<T> {
  return { ok: false, error: new AppError(code, message, details) };
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof Error) {
    return new AppError('UNKNOWN_ERROR', error.message);
  }
  return new AppError('UNKNOWN_ERROR', 'An unexpected error occurred.');
}
