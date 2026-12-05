import Constants from 'expo-constants';
import { AppError } from '@/shared/types/errors';

export type AppEnvironment = 'development' | 'staging' | 'production';
export type EmailVerificationPolicy = 'optional' | 'required';

export interface AuthEnvironmentPolicy {
  appEnv: AppEnvironment;
  emailVerificationRequired: boolean;
  allowImmediateSignupSession: boolean;
}

function readRuntimeEnv(key: 'EXPO_PUBLIC_APP_ENV' | 'EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION'): string | undefined {
  const envObj = process.env as Record<string, string | undefined>;
  const dynamicVal = envObj[key]?.trim();
  if (dynamicVal) return dynamicVal;

  if (key === 'EXPO_PUBLIC_APP_ENV') {
    const inlineVal = process.env.EXPO_PUBLIC_APP_ENV?.trim();
    if (inlineVal) return inlineVal;
    const extraVal = Constants.expoConfig?.extra?.appEnv as string | undefined;
    return extraVal?.trim() || undefined;
  }

  const inlineVal = process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION?.trim();
  if (inlineVal) return inlineVal;
  const extraVal = Constants.expoConfig?.extra?.authEmailVerification as string | undefined;
  return extraVal?.trim() || undefined;
}

export function resolveAppEnvironment(): AppEnvironment {
  const raw = readRuntimeEnv('EXPO_PUBLIC_APP_ENV') || 'development';

  if (raw === 'production' || raw === 'staging' || raw === 'development') {
    return raw;
  }
  throw new AppError(
    'AUTH_POLICY_CONFLICT',
    `Unsupported EXPO_PUBLIC_APP_ENV "${raw}". Expected development, staging, or production.`
  );
}

/**
 * Resolves and validates environment-specific email verification rules.
 * - development: password signup proceeds without requiring email verification.
 * - staging: defaults to optional unless explicitly configured as required/optional.
 * - production: requires an explicit verification policy and refuses to silently disable it.
 */
export function getAuthEnvironmentPolicy(): AuthEnvironmentPolicy {
  const appEnv = resolveAppEnvironment();
  const rawSetting = readRuntimeEnv('EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION')?.toLowerCase();

  if (appEnv === 'production') {
    if (
      rawSetting === 'optional' ||
      rawSetting === 'disabled' ||
      rawSetting === 'false' ||
      rawSetting === 'off'
    ) {
      throw new AppError(
        'AUTH_POLICY_CONFLICT',
        'Production builds cannot disable email verification. Set EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION=required.'
      );
    }
    if (rawSetting !== 'required') {
      throw new AppError(
        'AUTH_POLICY_CONFLICT',
        'Production environment requires an explicit email verification policy (EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION=required).'
      );
    }
    return {
      appEnv,
      emailVerificationRequired: true,
      allowImmediateSignupSession: false,
    };
  }

  if (appEnv === 'staging') {
    if (rawSetting && rawSetting !== 'required' && rawSetting !== 'optional') {
      throw new AppError(
        'AUTH_POLICY_CONFLICT',
        `Invalid EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION value "${rawSetting}" for staging.`
      );
    }
    const required = rawSetting === 'required';
    return {
      appEnv,
      emailVerificationRequired: required,
      allowImmediateSignupSession: !required,
    };
  }

  // Development: immediate password signup without email verification
  if (rawSetting === 'required') {
    return {
      appEnv,
      emailVerificationRequired: true,
      allowImmediateSignupSession: false,
    };
  }

  return {
    appEnv,
    emailVerificationRequired: false,
    allowImmediateSignupSession: true,
  };
}
