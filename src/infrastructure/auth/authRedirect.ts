import Constants from 'expo-constants';
import * as Linking from 'expo-linking';

export const AUTH_CALLBACK_PATH = 'auth/callback' as const;
export const AUTH_RESET_PATH = 'auth/reset' as const;

export type AuthCallbackRoutePath = typeof AUTH_CALLBACK_PATH | typeof AUTH_RESET_PATH;

/**
 * Resolves the active runtime URI scheme from Expo's manifest (which reflects
 * development = morrow-dev, staging = morrow-staging, production = morrow)
 * with a fallback to EXPO_PUBLIC_APP_SCHEME only when manifest is unavailable.
 */
export function getRuntimeScheme(): string {
  const manifestScheme = Constants.expoConfig?.scheme;
  if (typeof manifestScheme === 'string' && manifestScheme.trim()) {
    return manifestScheme.trim();
  }
  if (Array.isArray(manifestScheme) && manifestScheme[0]?.trim()) {
    return manifestScheme[0].trim();
  }
  const envScheme = process.env.EXPO_PUBLIC_APP_SCHEME?.trim();
  return envScheme || 'morrow';
}

/**
 * Builds an environment-aware auth redirect URL via expo-linking.
 * - Expo Go: exp://<host>:<port>/--/<path>
 * - Dev / Staging / Production builds: <runtime-scheme>://<path>
 * - Web: https://<origin>/<path>
 */
export function buildAuthRedirectUrl(path: AuthCallbackRoutePath): string {
  try {
    return Linking.createURL(path);
  } catch {
    return `${getRuntimeScheme()}://${path}`;
  }
}

export function getEmailVerificationRedirectUrl(): string {
  return buildAuthRedirectUrl(AUTH_CALLBACK_PATH);
}

export function getPasswordRecoveryRedirectUrl(): string {
  return buildAuthRedirectUrl(AUTH_RESET_PATH);
}

export interface ParsedAuthCallbackParams {
  code: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  type: string | null;
  tokenHash: string | null;
  accessToken: string | null;
  refreshToken: string | null;
}

function pickParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | null {
  const val = params[key];
  if (Array.isArray(val)) return val[0]?.trim() || null;
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

function parseQueryStringMap(rawQuery: string): Record<string, string> {
  const result: Record<string, string> = {};
  const cleaned = rawQuery.replace(/^[?#]/, '');
  if (!cleaned) return result;
  try {
    const search = new URLSearchParams(cleaned);
    search.forEach((value, key) => {
      if (value) result[key] = value;
    });
  } catch {
    // Ignore malformed query fragments
  }
  return result;
}

/**
 * Extracts Supabase auth callback parameters safely from Expo Router search params
 * and an optional raw incoming URL (query or hash fragment).
 */
export function extractAuthCallbackParams(
  routeParams: Record<string, string | string[] | undefined>,
  rawUrl?: string | null
): ParsedAuthCallbackParams {
  let urlParams: Record<string, string> = {};
  let hashParams: Record<string, string> = {};

  if (rawUrl) {
    try {
      const parsed = Linking.parse(rawUrl);
      if (parsed.queryParams) {
        for (const [k, v] of Object.entries(parsed.queryParams)) {
          if (typeof v === 'string' && v) urlParams[k] = v;
          else if (Array.isArray(v) && typeof v[0] === 'string' && v[0]) urlParams[k] = v[0];
        }
      }
      const hashIdx = rawUrl.indexOf('#');
      if (hashIdx >= 0) {
        hashParams = parseQueryStringMap(rawUrl.slice(hashIdx + 1));
      }
      const qIdx = rawUrl.indexOf('?');
      if (qIdx >= 0 && Object.keys(urlParams).length === 0) {
        const end = hashIdx > qIdx ? hashIdx : rawUrl.length;
        urlParams = parseQueryStringMap(rawUrl.slice(qIdx + 1, end));
      }
    } catch {
      // Safe fallback to routeParams only
    }
  }

  const read = (key: string): string | null =>
    pickParam(routeParams, key) ?? urlParams[key] ?? hashParams[key] ?? null;

  return {
    code: read('code'),
    error: read('error'),
    errorCode: read('error_code'),
    errorDescription: read('error_description'),
    type: read('type'),
    tokenHash: read('token_hash'),
    accessToken: read('access_token'),
    refreshToken: read('refresh_token'),
  };
}
