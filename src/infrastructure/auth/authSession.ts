import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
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
        const displayName =
          (user.user_metadata?.display_name as string | undefined) ??
          user.email?.split('@')[0] ??
          'Morrow User';
        await profileRepository.ensureProfile({
          id: user.id,
          displayName,
          email: user.email ?? '',
        });
        return {
          id: user.id,
          email: user.email ?? '',
          displayName,
          mode: 'supabase',
        };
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

  async signUpWithEmail(params: {
    displayName: string;
    email: string;
    password: string;
  }): Promise<{ user: AuthSessionUser | null; needsEmailVerification: boolean }> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY or continue in Offline Local Workspace.'
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        data: {
          display_name: params.displayName.trim(),
        },
      },
    });

    if (error) {
      throw new AppError('AUTH_INVALID_CREDENTIALS', error.message);
    }

    if (!data.user) {
      throw new AppError('UNKNOWN_ERROR', 'Account could not be created.');
    }

    if (!data.session) {
      return { user: null, needsEmailVerification: true };
    }

    await profileRepository.ensureProfile({
      id: data.user.id,
      displayName: params.displayName.trim(),
      email: data.user.email ?? params.email.trim(),
    });

    return {
      user: {
        id: data.user.id,
        email: data.user.email ?? params.email.trim(),
        displayName: params.displayName.trim(),
        mode: 'supabase',
      },
      needsEmailVerification: false,
    };
  },

  async signInWithEmail(params: { email: string; password: string }): Promise<AuthSessionUser> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured. Configure .env.local or use Offline Local Workspace.'
      );
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: params.email.trim(),
      password: params.password,
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('email not confirmed')) {
        throw new AppError(
          'AUTH_EMAIL_NOT_VERIFIED',
          'Please verify your email address before signing in.'
        );
      }
      throw new AppError('AUTH_INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    const user = data.user;
    const displayName =
      (user.user_metadata?.display_name as string | undefined) ??
      user.email?.split('@')[0] ??
      'Morrow User';

    await profileRepository.ensureProfile({
      id: user.id,
      displayName,
      email: user.email ?? params.email.trim(),
    });

    return {
      id: user.id,
      email: user.email ?? params.email.trim(),
      displayName,
      mode: 'supabase',
    };
  },

  async sendPasswordReset(email: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new AppError(
        'AUTH_NOT_CONFIGURED',
        'Supabase environment variables are not configured.'
      );
    }
    const scheme = process.env.EXPO_PUBLIC_APP_SCHEME || 'morrow';
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${scheme}://auth/reset`,
    });
    if (error) {
      throw new AppError('UNKNOWN_ERROR', error.message);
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
