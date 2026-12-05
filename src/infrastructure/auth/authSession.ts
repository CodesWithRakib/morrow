import type { Session, User } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import {
  getAuthEnvironmentPolicy,
} from '@/infrastructure/auth/authPolicy';
import {
  getEmailVerificationRedirectUrl,
  getPasswordRecoveryRedirectUrl,
  type ParsedAuthCallbackParams,
} from '@/infrastructure/auth/authRedirect';
import { getSupabaseClient, isSupabaseConfigured } from '@/infrastructure/supabase/client';
import { AppError } from '@/shared/types/errors';
import { generateUuid } from '@/shared/utils/uuid';

const LOCAL_SESSION_KEY = 'morrow.local_user_id';
const LOCAL_WELCOME_SEEN_KEY = 'morrow.welcome_seen';

export interface AuthSessionUser {
  id: string;
  email: string;
  displayName: string;
  mode: 'supabase' | 'local';
}

const inFlightCodeExchanges = new Map<string, Promise<AuthSessionUser>>();
const completedCodeExchanges = new Map<string, AuthSessionUser>();

/** Exposed strictly for isolated unit tests to reset single-flight exchange cache. */
export function __resetCodeExchangeCacheForTests(): void {
  inFlightCodeExchanges.clear();
  completedCodeExchanges.clear();
}

function isNetworkFailure(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('network request failed') ||
    m.includes('failed to fetch') ||
    m.includes('network error') ||
    m.includes('timed out') ||
    m.includes('fetch')
  );
}

function isExpiredOrInvalidGrant(message: string, code?: string | null): boolean {
  const m = message.toLowerCase();
  const c = (code ?? '').toLowerCase();
  return (
    c === 'otp_expired' ||
    c === 'access_denied' ||
    m.includes('expired') ||
    m.includes('invalid') ||
    m.includes('already used') ||
    m.includes('code verifier')
  );
}

function resolveDisplayNameFromUser(user: User, fallbackName?: string): string {
  const metaName = user.user_metadata?.display_name;
  if (typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim();
  }
  if (fallbackName && fallbackName.trim()) {
    return fallbackName.trim();
  }
  return user.email?.split('@')[0] ?? 'Morrow User';
}

async function hydrateSupabaseUser(user: User, fallbackName?: string): Promise<AuthSessionUser> {
  const displayName = resolveDisplayNameFromUser(user, fallbackName);
  const email = user.email ?? '';

  const localExisting = await profileRepository.getById(user.id);
  if (!localExisting) {
    const supabase = getSupabaseClient();
    if (supabase && typeof supabase.from === 'function') {
      try {
        const { data: remoteProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        if (remoteProfile) {
          await profileRepository.seedFromRemote({
            ...remoteProfile,
            onboarding_completed: Boolean(remoteProfile.onboarding_completed),
          });
          return {
            id: user.id,
            email,
            displayName: remoteProfile.display_name || displayName,
            mode: 'supabase',
          };
        }
      } catch {
        // Offline or network hiccup: fall back safely to local profile creation
      }
    }

    await profileRepository.ensureProfile({
      id: user.id,
      displayName,
      email,
    });
  }

  return {
    id: user.id,
    email,
    displayName: localExisting?.display_name || displayName,
    mode: 'supabase',
  };
}

async function getKv(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setKv(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteKv(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export const authService = {
  async restoreSession(): Promise<AuthSessionUser | null> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (user) {
        return hydrateSupabaseUser(user);
      }
    }

    const localId = await getKv(LOCAL_SESSION_KEY);
    if (localId) {
      const profile = await profileRepository.getById(localId);
      if (profile) {
        return {
          id: profile.id,
          email: profile.email,
          displayName: profile.display_name,
          mode: 'local',
        };
      }
    }

    return null;
  },

  async getCurrentSupabaseSession(): Promise<Session | null> {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session ?? null;
  },

  async signUpWithEmail(params: {
    displayName: string;
    email: string;
    password: string;
  }): Promise<{
    user: AuthSessionUser | null;
    needsEmailVerification: boolean;
    policyMismatch?: boolean;
  }> {
    const policy = getAuthEnvironmentPolicy();
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY or continue in Offline Local Workspace.'
      );
    }

    const trimmedEmail = params.email.trim();
    const trimmedName = params.displayName.trim();

    let data: { user: User | null; session: Session | null };
    let error: { message: string; status?: number } | null;

    try {
      const res = await supabase.auth.signUp({
        email: trimmedEmail,
        password: params.password,
        options: {
          emailRedirectTo: getEmailVerificationRedirectUrl(),
          data: {
            display_name: trimmedName,
          },
        },
      });
      data = res.data;
      error = res.error;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Network error';
      throw new AppError(
        'NETWORK_UNAVAILABLE',
        isNetworkFailure(msg)
          ? 'Unable to connect to Morrow authentication. Check your internet connection.'
          : msg
      );
    }

    if (error) {
      if (isNetworkFailure(error.message)) {
        throw new AppError(
          'NETWORK_UNAVAILABLE',
          'Unable to connect to Morrow authentication. Check your internet connection.'
        );
      }
      const lower = error.message.toLowerCase();
      if (
        lower.includes('already registered') ||
        lower.includes('already exists') ||
        lower.includes('user already')
      ) {
        throw new AppError(
          'AUTH_INVALID_CREDENTIALS',
          'An account with this email already exists. Try signing in instead.'
        );
      }
      throw new AppError('AUTH_INVALID_CREDENTIALS', error.message);
    }

    if (!data.user) {
      throw new AppError('UNKNOWN_ERROR', 'Account could not be created.');
    }

    // Supabase returns empty identities when an obfuscated existing account matches
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new AppError(
        'AUTH_INVALID_CREDENTIALS',
        'An account with this email already exists. Try signing in or resetting your password.'
      );
    }

    if (!data.session) {
      if (policy.allowImmediateSignupSession) {
        return {
          user: null,
          needsEmailVerification: true,
          policyMismatch: true,
        };
      }
      return { user: null, needsEmailVerification: true, policyMismatch: false };
    }

    // In production (or when verification is explicitly required), reject unconfirmed sessions safely
    if (policy.emailVerificationRequired && !data.user.email_confirmed_at) {
      await supabase.auth.signOut().catch(() => undefined);
      throw new AppError(
        'AUTH_POLICY_CONFLICT',
        'Production auth policy requires verified email, but Supabase returned an unconfirmed session. Enable "Confirm email" in Supabase Dashboard.'
      );
    }

    const sessionUser = await hydrateSupabaseUser(data.user, trimmedName);
    return {
      user: sessionUser,
      needsEmailVerification: false,
    };
  },

  async resendVerificationEmail(email: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: getEmailVerificationRedirectUrl(),
      },
    });
    if (error) {
      if (isNetworkFailure(error.message)) {
        throw new AppError(
          'NETWORK_UNAVAILABLE',
          'Unable to connect. Check your internet connection.'
        );
      }
      throw new AppError('UNKNOWN_ERROR', error.message);
    }
  },

  async signInWithEmail(params: { email: string; password: string }): Promise<AuthSessionUser> {
    const policy = getAuthEnvironmentPolicy();
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured. Configure .env.local or use Offline Local Workspace.'
      );
    }

    const trimmedEmail = params.email.trim();
    let data: { user: User; session: Session };
    let error: { message: string } | null;

    try {
      const res = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password: params.password,
      });
      data = res.data as { user: User; session: Session };
      error = res.error;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Network error';
      throw new AppError(
        'NETWORK_UNAVAILABLE',
        isNetworkFailure(msg)
          ? 'Unable to connect. Check your internet connection and try again.'
          : msg
      );
    }

    if (error) {
      if (isNetworkFailure(error.message)) {
        throw new AppError(
          'NETWORK_UNAVAILABLE',
          'Unable to connect. Check your internet connection and try again.'
        );
      }
      const msg = error.message.toLowerCase();
      if (msg.includes('email not confirmed')) {
        throw new AppError(
          'AUTH_EMAIL_NOT_VERIFIED',
          policy.allowImmediateSignupSession
            ? 'This earlier account is still unverified in Supabase. Verify via the original email or confirm the user in Supabase Dashboard → Authentication → Users.'
            : 'Please verify your email address before signing in.'
        );
      }
      throw new AppError('AUTH_INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    if (policy.emailVerificationRequired && !data.user.email_confirmed_at) {
      await supabase.auth.signOut().catch(() => undefined);
      throw new AppError(
        'AUTH_EMAIL_NOT_VERIFIED',
        'Please verify your email address before signing in.'
      );
    }

    return hydrateSupabaseUser(data.user);
  },

  async sendPasswordReset(email: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getPasswordRecoveryRedirectUrl(),
    });
    if (error) {
      if (isNetworkFailure(error.message)) {
        throw new AppError(
          'NETWORK_UNAVAILABLE',
          'Unable to connect. Check your internet connection and try again.'
        );
      }
      throw new AppError('UNKNOWN_ERROR', error.message);
    }
  },

  /**
   * Single-flight PKCE authorization code exchange. Prevents duplicate calls
   * across React effect re-runs or deep-link replay events.
   */
  async exchangeCodeForSession(code: string): Promise<AuthSessionUser> {
    const trimmedCode = code.trim();
    if (!trimmedCode) {
      throw new AppError('AUTH_SESSION_EXPIRED', 'Verification code is missing.');
    }

    const alreadyCompleted = completedCodeExchanges.get(trimmedCode);
    if (alreadyCompleted) {
      return alreadyCompleted;
    }

    const existingFlight = inFlightCodeExchanges.get(trimmedCode);
    if (existingFlight) {
      return existingFlight;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }

    const task = (async () => {
      const { data, error } = await supabase.auth.exchangeCodeForSession(trimmedCode);
      if (error) {
        if (isNetworkFailure(error.message)) {
          throw new AppError(
            'NETWORK_UNAVAILABLE',
            'Network connection lost while verifying your link. Please try again.'
          );
        }
        throw new AppError(
          'AUTH_SESSION_EXPIRED',
          isExpiredOrInvalidGrant(error.message)
            ? 'This verification or recovery link has expired or was already used.'
            : error.message
        );
      }

      if (!data.session?.user) {
        throw new AppError(
          'AUTH_SESSION_EXPIRED',
          'No valid session could be established from this link.'
        );
      }

      const hydrated = await hydrateSupabaseUser(data.session.user);
      completedCodeExchanges.set(trimmedCode, hydrated);
      return hydrated;
    })();

    inFlightCodeExchanges.set(trimmedCode, task);
    try {
      return await task;
    } finally {
      inFlightCodeExchanges.delete(trimmedCode);
    }
  },

  /**
   * Processes deep-link callback parameters for either email confirmation or
   * password recovery, supporting PKCE (?code=...) as primary flow and safe
   * token_hash / session fallbacks.
   */
  async completeAuthCallback(
    parsed: ParsedAuthCallbackParams
  ): Promise<{ user: AuthSessionUser; source: 'pkce' | 'otp' | 'session' }> {
    if (parsed.error || parsed.errorDescription || parsed.errorCode) {
      const msg =
        parsed.errorDescription ||
        parsed.error ||
        'This link has expired or is no longer valid.';
      throw new AppError(
        isExpiredOrInvalidGrant(msg, parsed.errorCode)
          ? 'AUTH_SESSION_EXPIRED'
          : 'AUTH_INVALID_CREDENTIALS',
        isExpiredOrInvalidGrant(msg, parsed.errorCode)
          ? 'This link has expired or has already been used. Please request a new one.'
          : msg
      );
    }

    if (parsed.code) {
      const user = await this.exchangeCodeForSession(parsed.code);
      return { user, source: 'pkce' };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }

    if (parsed.tokenHash && parsed.type) {
      const otpType =
        parsed.type === 'recovery'
          ? 'recovery'
          : parsed.type === 'email_change'
            ? 'email_change'
            : 'email';
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: parsed.tokenHash,
        type: otpType,
      });
      if (error || !data.session?.user) {
        throw new AppError(
          'AUTH_SESSION_EXPIRED',
          'This verification link has expired or is invalid.'
        );
      }
      const user = await hydrateSupabaseUser(data.session.user);
      return { user, source: 'otp' };
    }

    if (parsed.accessToken && parsed.refreshToken) {
      const { data, error } = await supabase.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
      });
      if (error || !data.session?.user) {
        throw new AppError(
          'AUTH_SESSION_EXPIRED',
          'This link has expired or is invalid.'
        );
      }
      const user = await hydrateSupabaseUser(data.session.user);
      return { user, source: 'session' };
    }

    // Check if a session was already restored (e.g., replay/re-mount after exchange)
    const { data: existing } = await supabase.auth.getSession();
    if (existing.session?.user) {
      const user = await hydrateSupabaseUser(existing.session.user);
      return { user, source: 'session' };
    }

    throw new AppError(
      'AUTH_SESSION_EXPIRED',
      'Missing verification parameters. Request a fresh link from Morrow.'
    );
  },

  async updatePassword(newPassword: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }

    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw new AppError(
        'AUTH_SESSION_EXPIRED',
        'Your recovery session is missing or expired. Request a new password reset link.'
      );
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      if (isNetworkFailure(error.message)) {
        throw new AppError(
          'NETWORK_UNAVAILABLE',
          'Unable to connect. Check your internet connection and try again.'
        );
      }
      if (isExpiredOrInvalidGrant(error.message)) {
        throw new AppError(
          'AUTH_SESSION_EXPIRED',
          'Your recovery session has expired. Please request a new reset link.'
        );
      }
      throw new AppError('VALIDATION_ERROR', error.message);
    }
  },

  async startLocalWorkspace(displayName: string = 'Local Workspace'): Promise<AuthSessionUser> {
    const existingId = await getKv(LOCAL_SESSION_KEY);
    const id = existingId ?? generateUuid();
    await setKv(LOCAL_SESSION_KEY, id);
    const profile = await profileRepository.ensureProfile({
      id,
      displayName,
      email: 'local@device.morrow',
    });
    return {
      id: profile.id,
      email: profile.email,
      displayName: profile.display_name,
      mode: 'local',
    };
  },

  async signOut(): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    await deleteKv(LOCAL_SESSION_KEY);
  },

  async deleteAccount(userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase && isSupabaseConfigured()) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id === userId) {
        const { error } = await supabase.rpc('delete_own_account');
        if (error) {
          throw new AppError('UNKNOWN_ERROR', `Cloud deletion failed: ${error.message}`);
        }
        await supabase.auth.signOut().catch(() => undefined);
      }
    }

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(`DELETE FROM sync_outbox WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM sync_conflicts WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM sync_metadata WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM recent_searches WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM ai_artifacts WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM memory_relations WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM memory_items WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM memory_sources WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM reminders WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM saved_reports WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM daily_notes WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM time_sessions WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM activities WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM projects WHERE user_id = ?;`, userId);
      await db.runAsync(`DELETE FROM profiles WHERE id = ?;`, userId);
    });

    await deleteKv(LOCAL_SESSION_KEY);
    await deleteKv(LOCAL_WELCOME_SEEN_KEY);
  },

  isCloudConfigured: isSupabaseConfigured,
};
