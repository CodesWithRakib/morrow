import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { getAuthEnvironmentPolicy } from '@/infrastructure/auth/authPolicy';
import {
  extractAuthCallbackParams,
  getEmailVerificationRedirectUrl,
  getPasswordRecoveryRedirectUrl,
  getRuntimeScheme,
} from '@/infrastructure/auth/authRedirect';
import {
  __resetCodeExchangeCacheForTests,
  authService,
} from '@/infrastructure/auth/authSession';
import { runMigrations, setTestDatabaseExecutor } from '@/infrastructure/sqlite/database';
import {
  searchAndSyncRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { createInMemorySqliteExecutor } from '@/testing/nodeSqliteExecutor';

let mockManifestScheme: string | string[] | undefined = 'morrow-dev';

const mockCreateURL = jest.fn(
  (path: string) =>
    `${typeof mockManifestScheme === 'string' ? mockManifestScheme : 'morrow'}://${path}`
);

jest.mock('expo-linking', () => {
  const actual = jest.requireActual('expo-linking');
  return {
    ...actual,
    createURL: (path: string) => mockCreateURL(path),
  };
});

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return {
        scheme: mockManifestScheme,
      };
    },
  },
}));

const mockSignUp = jest.fn();
const mockSignInWithPassword = jest.fn();
const mockResetPasswordForEmail = jest.fn();
const mockExchangeCodeForSession = jest.fn();
const mockGetSession = jest.fn();
const mockUpdateUser = jest.fn();
const mockSignOut = jest.fn().mockResolvedValue({ error: null });
const mockResend = jest.fn();
const mockMaybeSingle = jest.fn<Promise<{ data: Record<string, unknown> | null; error: null }>, []>(
  async () => ({ data: null, error: null })
);
const mockFrom = jest.fn(() => ({
  select: () => ({
    eq: () => ({
      maybeSingle: mockMaybeSingle,
    }),
  }),
}));

const mockSupabaseInstance = {
  auth: {
    signUp: mockSignUp,
    signInWithPassword: mockSignInWithPassword,
    resetPasswordForEmail: mockResetPasswordForEmail,
    exchangeCodeForSession: mockExchangeCodeForSession,
    getSession: mockGetSession,
    updateUser: mockUpdateUser,
    signOut: mockSignOut,
    resend: mockResend,
  },
  from: mockFrom,
};

jest.mock('@/infrastructure/supabase/client', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  getSupabaseClient: jest.fn(() => mockSupabaseInstance),
}));

describe('Supabase Auth, Environment Policy, PKCE, Recovery & Offline Fallback', () => {
  const originalEnv = process.env;

  beforeEach(async () => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION;
    mockGetSession.mockResolvedValue({ data: { session: null } });

    mockManifestScheme = 'morrow-dev';
    mockCreateURL.mockImplementation(
      (path: string) =>
        `${typeof mockManifestScheme === 'string' ? mockManifestScheme : 'morrow'}://${path}`
    );
    __resetCodeExchangeCacheForTests();
    const exec = createInMemorySqliteExecutor();
    await runMigrations(exec);
    setTestDatabaseExecutor(exec);
  });

  afterEach(() => {
    process.env = originalEnv;
    setTestDatabaseExecutor(null);
  });

  test('enforces environment-specific verification policy and refuses silent production bypass', () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    expect(getAuthEnvironmentPolicy()).toEqual({
      appEnv: 'development',
      emailVerificationRequired: false,
      allowImmediateSignupSession: true,
    });

    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    expect(() => getAuthEnvironmentPolicy()).toThrow('explicit email verification policy');

    process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION = 'optional';
    expect(() => getAuthEnvironmentPolicy()).toThrow('cannot disable email verification');

    process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION = 'required';
    expect(getAuthEnvironmentPolicy()).toEqual({
      appEnv: 'production',
      emailVerificationRequired: true,
      allowImmediateSignupSession: false,
    });
  });

  test('produces centralized runtime redirect URLs via expo-linking without hardcoded mismatch', () => {
    const verifyUrl = getEmailVerificationRedirectUrl();
    const resetUrl = getPasswordRecoveryRedirectUrl();

    expect(mockCreateURL).toHaveBeenCalledWith('auth/callback');
    expect(mockCreateURL).toHaveBeenCalledWith('auth/reset');
    expect(verifyUrl).toContain('auth/callback');
    expect(resetUrl).toContain('auth/reset');
    expect(getRuntimeScheme()).toBe('morrow-dev');
    expect(Constants.expoConfig?.scheme).toBe('morrow-dev');
    expect(typeof Linking.parse).toBe('function');
  });

  test('falls back cleanly to runtime scheme from Expo manifest when createURL is unavailable', () => {
    mockManifestScheme = 'morrow-dev';
    mockCreateURL.mockImplementation(() => {
      throw new Error('No hostUri');
    });

    expect(getEmailVerificationRedirectUrl()).toBe('morrow-dev://auth/callback');
    expect(getPasswordRecoveryRedirectUrl()).toBe('morrow-dev://auth/reset');

    mockManifestScheme = 'morrow';
    expect(getEmailVerificationRedirectUrl()).toBe('morrow://auth/callback');
    expect(getPasswordRecoveryRedirectUrl()).toBe('morrow://auth/reset');
  });

  test('development signup creates immediate authenticated session and local profile when Supabase Confirm email is disabled', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    mockSignUp.mockResolvedValue({
      data: {
        user: {
          id: 'dev-user-1',
          email: 'arif@example.com',
          user_metadata: { display_name: 'Arif Rahman' },
          identities: [{ id: 'id-1' }],
        },
        session: {
          access_token: 'token-1',
          user: { id: 'dev-user-1' },
        },
      },
      error: null,
    });

    const result = await authService.signUpWithEmail({
      displayName: 'Arif Rahman',
      email: 'arif@example.com',
      password: 'Password123',
    });

    expect(result).toEqual({
      user: {
        id: 'dev-user-1',
        email: 'arif@example.com',
        displayName: 'Arif Rahman',
        mode: 'supabase',
      },
      needsEmailVerification: false,
    });
    expect(await profileRepository.getById('dev-user-1')).not.toBeNull();
  });

  test('signup flags policyMismatch in dev and never fakes a session when Supabase returns null session', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    mockSignUp.mockResolvedValue({
      data: {
        user: {
          id: 'user-verify-1',
          email: 'maya@example.com',
          identities: [{ id: 'id-1' }],
        },
        session: null,
      },
      error: null,
    });

    const result = await authService.signUpWithEmail({
      displayName: 'Maya Lin',
      email: 'maya@example.com',
      password: 'Password123',
    });

    expect(mockSignUp).toHaveBeenCalledWith({
      email: 'maya@example.com',
      password: 'Password123',
      options: {
        emailRedirectTo: getEmailVerificationRedirectUrl(),
        data: { display_name: 'Maya Lin' },
      },
    });
    expect(result).toEqual({
      user: null,
      needsEmailVerification: true,
      policyMismatch: true,
    });
    expect(await profileRepository.getById('user-verify-1')).toBeNull();
  });

  test('production signup rejects unconfirmed session safely when verification is required', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION = 'required';

    mockSignUp.mockResolvedValue({
      data: {
        user: {
          id: 'prod-unconfirmed',
          email: 'prod@example.com',
          email_confirmed_at: null,
          identities: [{ id: 'id-1' }],
        },
        session: { access_token: 'unconfirmed-tok' },
      },
      error: null,
    });

    await expect(
      authService.signUpWithEmail({
        displayName: 'Prod User',
        email: 'prod@example.com',
        password: 'Password123',
      })
    ).rejects.toThrow('requires verified email');
    expect(mockSignOut).toHaveBeenCalled();
  });

  test('signup handles duplicate account (error or empty identities) and network errors cleanly', async () => {
    mockSignUp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'User already registered' },
    });
    await expect(
      authService.signUpWithEmail({
        displayName: 'Arif',
        email: 'arif@example.com',
        password: 'Password123',
      })
    ).rejects.toThrow('already exists');

    mockSignUp.mockResolvedValueOnce({
      data: {
        user: { id: 'obfuscated', email: 'arif@example.com', identities: [] },
        session: null,
      },
      error: null,
    });
    await expect(
      authService.signUpWithEmail({
        displayName: 'Arif',
        email: 'arif@example.com',
        password: 'Password123',
      })
    ).rejects.toThrow('already exists');

    mockSignUp.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(
      authService.signUpWithEmail({
        displayName: 'Arif',
        email: 'arif@example.com',
        password: 'Password123',
      })
    ).rejects.toThrow('internet connection');
  });

  test('login succeeds with valid credentials, rejects invalid password, and handles existing unverified accounts safely', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        user: {
          id: 'login-user-1',
          email: 'arif@example.com',
          user_metadata: { display_name: 'Arif' },
        },
        session: { access_token: 'tok' },
      },
      error: null,
    });
    const signedIn = await authService.signInWithEmail({
      email: 'arif@example.com',
      password: 'Password123',
    });
    expect(signedIn.id).toBe('login-user-1');

    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });
    await expect(
      authService.signInWithEmail({
        email: 'arif@example.com',
        password: 'WrongPassword1',
      })
    ).rejects.toThrow('Email or password is incorrect');

    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Email not confirmed' },
    });
    await expect(
      authService.signInWithEmail({
        email: 'legacy-unverified@example.com',
        password: 'Password123',
      })
    ).rejects.toMatchObject({ code: 'AUTH_EMAIL_NOT_VERIFIED' });
  });

  test('logout signs out of Supabase and clears local workspace session', async () => {
    const local = await authService.startLocalWorkspace('Offline User');
    expect(local.mode).toBe('local');
    expect(await authService.restoreSession()).not.toBeNull();

    mockGetSession.mockResolvedValue({ data: { session: null } });
    await authService.signOut();

    expect(mockSignOut).toHaveBeenCalled();
    expect(await authService.restoreSession()).toBeNull();
  });

  test('callback exchanges PKCE authorization code once and hydrates profile (prevents duplicate exchange)', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: 'pkce-user-1',
            email: 'arif@example.com',
            user_metadata: { display_name: 'Arif Rahman' },
          },
        },
      },
      error: null,
    });

    const [first, second] = await Promise.all([
      authService.exchangeCodeForSession('pkce-code-abc'),
      authService.exchangeCodeForSession('pkce-code-abc'),
    ]);
    const third = await authService.exchangeCodeForSession('pkce-code-abc');

    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-code-abc');
    expect(first.id).toBe('pkce-user-1');
    expect(second.id).toBe('pkce-user-1');
    expect(third.displayName).toBe('Arif Rahman');
    expect(await profileRepository.getById('pkce-user-1')).not.toBeNull();
  });

  test('handles expired callback parameters and expired code exchange gracefully', async () => {
    const parsedError = extractAuthCallbackParams(
      {
        error: 'access_denied',
        error_code: 'otp_expired',
        error_description: 'Email link is invalid or has expired',
      },
      null
    );
    await expect(authService.completeAuthCallback(parsedError)).rejects.toThrow(
      'expired or has already been used'
    );

    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'Token has expired or is invalid' },
    });
    await expect(authService.exchangeCodeForSession('expired-code')).rejects.toThrow(
      'expired or was already used'
    );
  });

  test('sendPasswordReset uses centralized runtime recovery redirect URL', async () => {
    mockResetPasswordForEmail.mockResolvedValue({ error: null });

    await authService.sendPasswordReset('arif@example.com');

    expect(mockResetPasswordForEmail).toHaveBeenCalledWith('arif@example.com', {
      redirectTo: getPasswordRecoveryRedirectUrl(),
    });
  });

  test('updatePassword succeeds with valid recovery session and blocks without session', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(authService.updatePassword('NewPass123')).rejects.toThrow(
      'missing or expired'
    );
    expect(mockUpdateUser).not.toHaveBeenCalled();

    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'u1' } } },
    });
    mockUpdateUser.mockResolvedValueOnce({ error: null });

    await authService.updatePassword('NewPass123');
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'NewPass123' });
  });

  test('restoreSession persists and restores active Supabase session cleanly', async () => {
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'persisted-user-1',
            email: 'tariq@example.com',
            user_metadata: { display_name: 'Tariq' },
          },
        },
      },
    });

    const restored = await authService.restoreSession();
    expect(restored).toEqual({
      id: 'persisted-user-1',
      email: 'tariq@example.com',
      displayName: 'Tariq',
      mode: 'supabase',
    });
    expect(await profileRepository.getById('persisted-user-1')).not.toBeNull();
  });

  test('login on a fresh device hydrates existing cloud profile without queuing onboarding_completed=false overwrite', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: 'cloud-user-9',
        display_name: 'Maya Cloud',
        email: 'maya@example.com',
        timezone: 'UTC',
        locale: 'en-US',
        work_type: 'freelancer',
        working_style: 'client_retainers',
        daily_target_minutes: 240,
        theme_preference: 'dark',
        week_starts_on: 1,
        onboarding_completed: true,
        version: 3,
        created_at: '2026-12-01T00:00:00.000Z',
        updated_at: '2026-12-04T00:00:00.000Z',
      },
      error: null,
    });

    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        user: {
          id: 'cloud-user-9',
          email: 'maya@example.com',
          user_metadata: { display_name: 'Maya Cloud' },
        },
        session: { access_token: 'tok-9' },
      },
      error: null,
    });

    await authService.signInWithEmail({
      email: 'maya@example.com',
      password: 'Password123',
    });

    const localProfile = await profileRepository.getById('cloud-user-9');
    expect(localProfile?.onboarding_completed).toBe(true);
    expect(localProfile?.theme_preference).toBe('dark');
    expect(await searchAndSyncRepository.getOutboxCount('cloud-user-9')).toBe(0);
  });

  test('supabase client configures SecureStore, PKCE flow, autoRefreshToken, persistSession, and detectSessionInUrl: false', () => {
    jest.isolateModules(() => {
      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://demo.supabase.co';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'demo-anon-key-12345';
      const createClientMock = jest.fn(() => ({ auth: {} }));
      jest.doMock('@supabase/supabase-js', () => ({
        createClient: createClientMock,
      }));
      const actualClient = jest.requireActual('@/infrastructure/supabase/client');
      actualClient.getSupabaseClient();

      expect(createClientMock).toHaveBeenCalledWith(
        'https://demo.supabase.co',
        'demo-anon-key-12345',
        expect.objectContaining({
          auth: expect.objectContaining({
            flowType: 'pkce',
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: false,
            storage: expect.objectContaining({
              getItem: expect.any(Function),
              setItem: expect.any(Function),
              removeItem: expect.any(Function),
            }),
          }),
        })
      );
    });
  });
});
