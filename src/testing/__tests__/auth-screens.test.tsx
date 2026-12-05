import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@/design-system/theme/ThemeProvider';
import AuthCallbackScreen from '../../../app/auth/callback';
import ResetPasswordScreen from '../../../app/auth/reset';
import AuthScreen from '../../../app/(auth)/auth';
import WelcomeScreen from '../../../app/(onboarding)/welcome';
import { authService } from '@/infrastructure/auth/authSession';

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
let mockLinkingUrl: string | null = null;
const mockRefreshSession = jest.fn().mockResolvedValue(undefined);

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('expo-linking', () => {
  const actual = jest.requireActual('expo-linking');
  return {
    ...actual,
    useLinkingURL: () => mockLinkingUrl,
  };
});

jest.mock('@/features/shared/useAuthAndSync', () => ({
  useAuth: () => ({
    refreshSession: mockRefreshSession,
  }),
}));

jest.mock('@/infrastructure/sqlite/repositories/profileRepository', () => ({
  profileRepository: {
    updateProfile: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('@/infrastructure/sqlite/repositories/notesAndReportsRepository', () => ({
  reminderRepository: {
    upsert: jest.fn().mockResolvedValue(null),
  },
}));

function wrap(ui: React.ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 852 },
        insets: { top: 24, left: 0, right: 0, bottom: 16 },
      }}
    >
      <ThemeProvider preference="light" onChangePreference={() => undefined}>
        {ui}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('Auth Callback & Password Reset Screens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
    mockLinkingUrl = null;
  });

  test('callback screen exchanges PKCE code once and renders verified state', async () => {
    mockParams = { code: 'pkce-123' };
    const completeSpy = jest
      .spyOn(authService, 'completeAuthCallback')
      .mockResolvedValue({
        user: {
          id: 'u-1',
          email: 'arif@example.com',
          displayName: 'Arif',
          mode: 'supabase',
        },
        source: 'pkce',
      });

    const { getByText } = await render(wrap(<AuthCallbackScreen />));

    await waitFor(() => {
      expect(getByText('Email verified')).toBeTruthy();
    });
    expect(completeSpy).toHaveBeenCalledTimes(1);
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('Continue to Morrow'));
    expect(mockReplace).toHaveBeenCalledWith('/');
    completeSpy.mockRestore();
  });

  test('callback screen displays expired link state cleanly', async () => {
    mockParams = { error: 'access_denied', error_code: 'otp_expired' };

    const { getByText } = await render(wrap(<AuthCallbackScreen />));

    await waitFor(() => {
      expect(getByText('Verification link issue')).toBeTruthy();
    });

    await fireEvent.press(getByText('Back to Sign In'));
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/auth');
  });

  test('reset screen blocks password form when recovery session is invalid', async () => {
    mockParams = { code: 'bad-code' };
    const completeSpy = jest
      .spyOn(authService, 'completeAuthCallback')
      .mockRejectedValue(new Error('This link has expired or has already been used.'));

    const { getByText, queryByText } = await render(wrap(<ResetPasswordScreen />));

    await waitFor(() => {
      expect(getByText('Recovery link expired')).toBeTruthy();
    });
    expect(queryByText('Update password')).toBeNull();
    completeSpy.mockRestore();
  });

  test('reset screen validates new password and calls updatePassword when recovery session is valid', async () => {
    mockParams = { code: 'valid-recovery-code' };
    const completeSpy = jest
      .spyOn(authService, 'completeAuthCallback')
      .mockResolvedValue({
        user: {
          id: 'u-1',
          email: 'arif@example.com',
          displayName: 'Arif',
          mode: 'supabase',
        },
        source: 'pkce',
      });
    const sessionSpy = jest
      .spyOn(authService, 'getCurrentSupabaseSession')
      .mockResolvedValue({ user: { id: 'u-1' } } as never);
    const updateSpy = jest
      .spyOn(authService, 'updatePassword')
      .mockResolvedValue(undefined);
    const signOutSpy = jest
      .spyOn(authService, 'signOut')
      .mockResolvedValue(undefined);

    const { getByPlaceholderText, getByText } = await render(wrap(<ResetPasswordScreen />));

    await waitFor(() => {
      expect(getByText('Choose a new password')).toBeTruthy();
    });

    await fireEvent.changeText(getByPlaceholderText('At least 8 characters'), 'StrongPass9');
    await fireEvent.changeText(getByPlaceholderText('Repeat new password'), 'StrongPass9');
    await fireEvent.press(getByText('Update password'));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('StrongPass9');
      expect(getByText('Password updated')).toBeTruthy();
    });

    await fireEvent.press(getByText('Sign in'));
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/auth');

    completeSpy.mockRestore();
    sessionSpy.mockRestore();
    updateSpy.mockRestore();
    signOutSpy.mockRestore();
  });

  test('WelcomeScreen routes Already have an account directly to signin mode and AuthScreen defaults to Login', async () => {
    const { getByText } = await render(wrap(<WelcomeScreen />));
    await fireEvent.press(getByText('I already have an account'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/auth',
      params: { mode: 'signin' },
    });

    mockParams = { mode: 'signin' };
    const authView = await render(wrap(<AuthScreen />));
    expect(authView.getByText('Welcome back')).toBeTruthy();
    expect(authView.getByText('Sign in')).toBeTruthy();
    expect(authView.queryByText('Create your ledger')).toBeNull();
    expect(authView.queryByText('Create account')).toBeNull();

    await fireEvent.press(authView.getByLabelText("Don't have an account? Sign up"));
    expect(authView.getByText('Create your ledger')).toBeTruthy();
    expect(authView.getByText('Create account')).toBeTruthy();

    await fireEvent.press(authView.getByLabelText('Already have an account? Sign in'));
    expect(authView.getByText('Welcome back')).toBeTruthy();
  });
});
