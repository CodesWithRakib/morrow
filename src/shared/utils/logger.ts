const SENSITIVE_KEYS = ['password', 'token', 'access_token', 'refresh_token', 'email', 'went_well', 'needs_attention', 'general_note', 'description'];

function redactObject(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redactObject);

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.includes(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else if (typeof val === 'object' && val !== null) {
      out[key] = redactObject(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (__DEV__) {
      console.info(`[Morrow] ${message}`, meta ? redactObject(meta) : '');
    }
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (__DEV__) {
      console.warn(`[Morrow] ${message}`, meta ? redactObject(meta) : '');
    }
  },
  error(message: string, error?: unknown, meta?: Record<string, unknown>) {
    const safeError = error instanceof Error ? { name: error.name, message: error.message } : error;
    console.error(`[Morrow] ${message}`, safeError, meta ? redactObject(meta) : '');
  },
};
