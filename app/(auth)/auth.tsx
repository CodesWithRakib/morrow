import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Eye, EyeOff } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IconButton, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { ErrorState } from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { BrandMark } from '@/design-system/illustrations/BrandMark';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import {
  loginSchema,
  signupSchema,
  type LoginFormValues,
  type SignupFormValues,
} from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { authService } from '@/infrastructure/auth/authSession';
import {
  requestNotificationPermissionContextually,
  syncReminderSchedules,
} from '@/infrastructure/notifications/notificationScheduler';
import { AppError } from '@/shared/types/errors';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';

export default function AuthScreen() {
  const router = useRouter();
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const { colors } = useTheme();
  const { refreshSession } = useAuth();
  const onboardingDraft = useUiStore((s) => s.onboardingDraft);
  const showToast = useUiStore((s) => s.showToast);

  const resolvedParamMode: 'signin' | 'signup' =
    modeParam === 'signup' ? 'signup' : 'signin';
  const [modeOverride, setModeOverride] = useState<{
    param: 'signin' | 'signup';
    mode: 'signin' | 'signup';
  } | null>(null);
  const mode: 'signin' | 'signup' =
    modeOverride && modeOverride.param === resolvedParamMode
      ? modeOverride.mode
      : resolvedParamMode;
  const setMode = (nextMode: 'signin' | 'signup') => {
    setModeOverride({ param: resolvedParamMode, mode: nextMode });
  };
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const cloudConfigured = authService.isCloudConfigured();
  const googleConfigured = Boolean(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim());

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const signupForm = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const applyOnboardingPrefs = async (userId: string) => {
    await profileRepository.updateProfile(userId, {
      work_type: onboardingDraft.workType,
      working_style: onboardingDraft.workingStyle,
      daily_target_minutes: onboardingDraft.dailyTargetMinutes,
    });
    if (onboardingDraft.dailyReminderEnabled) {
      const saved = await reminderRepository.upsert(userId, 'daily_log', { enabled: true });
      const perm = await requestNotificationPermissionContextually().catch(() => 'denied' as const);
      if (perm === 'granted') {
        await syncReminderSchedules([saved]).catch(() => undefined);
      }
    }
  };

  const handleLogin = loginForm.handleSubmit(async (values) => {
    setServerError(null);
    setVerificationNotice(null);
    setSubmitting(true);
    try {
      await authService.signInWithEmail(values);
      await refreshSession();
      showToast({ message: 'Welcome back to Morrow.', tone: 'success' });
      router.replace('/');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to sign in.';
      setServerError(msg);
      if (e instanceof AppError && e.code === 'AUTH_EMAIL_NOT_VERIFIED') {
        setPendingVerificationEmail(values.email.trim());
      }
    } finally {
      setSubmitting(false);
    }
  });

  const handleSignup = signupForm.handleSubmit(async (values) => {
    setServerError(null);
    setVerificationNotice(null);
    setSubmitting(true);
    try {
      const res = await authService.signUpWithEmail({
        displayName: values.displayName,
        email: values.email,
        password: values.password,
      });

      if (res.needsEmailVerification) {
        setPendingVerificationEmail(values.email.trim());
        setVerificationNotice(
          res.policyMismatch
            ? 'Account created, but email confirmation is still enabled in Supabase Dashboard. Disable "Confirm email" in Auth → Providers → Email for instant dev signup, or check your inbox.'
            : `Account created. Check ${values.email.trim()} to verify your email, then sign in.`
        );
        loginForm.setValue('email', values.email.trim());
        setMode('signin');
        return;
      }

      if (res.user) {
        await applyOnboardingPrefs(res.user.id);
        await refreshSession();
        showToast({ message: 'Account created. Welcome to Morrow.', tone: 'success' });
        router.replace('/(onboarding)/first-project');
      }
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  });

  const handleLocalWorkspace = async () => {
    setServerError(null);
    setSubmitting(true);
    try {
      const localUser = await authService.startLocalWorkspace('My Workspace');
      await applyOnboardingPrefs(localUser.id);
      await refreshSession();
      router.replace('/(onboarding)/first-project');
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Unable to open local workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const pwdValue = useWatch({ control: signupForm.control, name: 'password' });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader
        rightSlot={<BrandMark size={28} />}
      />

      <View style={styles.content}>
        <EditorialTitle
          title={mode === 'signup' ? 'Create your ledger' : 'Welcome back'}
          subtitle={
            mode === 'signup'
              ? 'Keep your personal work memory synced and private.'
              : 'Sign in to continue tracking and reviewing your work.'
          }
        />

        {verificationNotice ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: colors.surface, borderColor: colors.success, gap: SPACING.sm },
            ]}
          >
            <Text style={[TYPOGRAPHY.body, { color: colors.foreground }]}>
              {verificationNotice}
            </Text>
            {pendingVerificationEmail ? (
              <SecondaryButton
                label="Resend verification email"
                loading={resending}
                onPress={async () => {
                  setResending(true);
                  try {
                    await authService.resendVerificationEmail(pendingVerificationEmail);
                    showToast({ message: 'Verification email resent.', tone: 'success' });
                  } catch (e) {
                    setServerError(
                      e instanceof Error ? e.message : 'Could not resend verification email.'
                    );
                  } finally {
                    setResending(false);
                  }
                }}
              />
            ) : null}
          </View>
        ) : null}

        {serverError ? (
          <View style={{ gap: SPACING.sm }}>
            <ErrorState title="Authentication issue" message={serverError} />
            {pendingVerificationEmail && !verificationNotice ? (
              <SecondaryButton
                label="Resend verification email"
                loading={resending}
                onPress={async () => {
                  setResending(true);
                  try {
                    await authService.resendVerificationEmail(pendingVerificationEmail);
                    showToast({ message: 'Verification email resent.', tone: 'success' });
                  } catch (e) {
                    setServerError(
                      e instanceof Error ? e.message : 'Could not resend verification email.'
                    );
                  } finally {
                    setResending(false);
                  }
                }}
              />
            ) : null}
          </View>
        ) : null}

        {mode === 'signup' ? (
          <View style={styles.form}>
            <Controller
              control={signupForm.control}
              name="displayName"
              render={({ field, fieldState }) => (
                <TextField
                  label="Full name"
                  placeholder="Arif Rahman"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  autoCapitalize="words"
                />
              )}
            />
            <Controller
              control={signupForm.control}
              name="email"
              render={({ field, fieldState }) => (
                <TextField
                  label="Email"
                  placeholder="you@domain.com"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={signupForm.control}
              name="password"
              render={({ field, fieldState }) => (
                <TextField
                  label="Password"
                  placeholder="At least 8 characters"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  secureTextEntry={!showPassword}
                  rightElement={
                    <IconButton
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      icon={
                        showPassword ? (
                          <EyeOff size={18} color={colors.muted} />
                        ) : (
                          <Eye size={18} color={colors.muted} />
                        )
                      }
                      onPress={() => setShowPassword((v) => !v)}
                    />
                  }
                />
              )}
            />

            {/* Inline Password Requirements */}
            <View style={styles.pwdHints}>
              <Text
                accessibilityLabel={`8 or more characters: ${pwdValue.length >= 8 ? 'met' : 'not met'}`}
                style={[
                  TYPOGRAPHY.micro,
                  { color: pwdValue.length >= 8 ? colors.success : colors.muted },
                ]}
              >
                {pwdValue.length >= 8 ? '✓' : '○'} 8+ characters
              </Text>
              <Text
                accessibilityLabel={`At least one letter: ${/[A-Za-z]/.test(pwdValue) ? 'met' : 'not met'}`}
                style={[
                  TYPOGRAPHY.micro,
                  { color: /[A-Za-z]/.test(pwdValue) ? colors.success : colors.muted },
                ]}
              >
                {/[A-Za-z]/.test(pwdValue) ? '✓' : '○'} Letter
              </Text>
              <Text
                accessibilityLabel={`At least one number: ${/\d/.test(pwdValue) ? 'met' : 'not met'}`}
                style={[
                  TYPOGRAPHY.micro,
                  { color: /\d/.test(pwdValue) ? colors.success : colors.muted },
                ]}
              >
                {/\d/.test(pwdValue) ? '✓' : '○'} Number
              </Text>
            </View>

            <Controller
              control={signupForm.control}
              name="confirmPassword"
              render={({ field, fieldState }) => (
                <TextField
                  label="Confirm password"
                  placeholder="Repeat password"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  secureTextEntry={!showPassword}
                />
              )}
            />

            <Controller
              control={signupForm.control}
              name="acceptTerms"
              render={({ field, fieldState }) => (
                <View style={{ gap: 4 }}>
                  <Pressable
                    onPress={() => field.onChange(!field.value)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: field.value }}
                    style={styles.termsRow}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        {
                          borderColor: field.value ? colors.primaryOlive : colors.border,
                          backgroundColor: field.value ? colors.primaryOlive : colors.surface,
                        },
                      ]}
                    >
                      {field.value ? (
                        <Check size={14} color={colors.primaryOliveForeground} />
                      ) : null}
                    </View>
                    <Text style={[TYPOGRAPHY.label, { color: colors.muted, flex: 1 }]}>
                      I agree to Morrow’s local-first data terms and privacy commitments.
                    </Text>
                  </Pressable>
                  {fieldState.error?.message ? (
                    <Text style={[TYPOGRAPHY.label, { color: colors.danger }]}>
                      {fieldState.error.message}
                    </Text>
                  ) : null}
                </View>
              )}
            />

            <PrimaryButton
              label="Create account"
              loading={submitting}
              onPress={handleSignup}
            />

            <Pressable
              onPress={() => {
                setServerError(null);
                setVerificationNotice(null);
                setMode('signin');
              }}
              accessibilityRole="button"
              accessibilityLabel="Already have an account? Sign in"
              style={styles.modeSwitchLink}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
                Already have an account?{' '}
                <Text style={{ color: colors.primaryOlive, fontWeight: '600' }}>
                  Sign in
                </Text>
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            <Controller
              control={loginForm.control}
              name="email"
              render={({ field, fieldState }) => (
                <TextField
                  label="Email"
                  placeholder="you@domain.com"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={loginForm.control}
              name="password"
              render={({ field, fieldState }) => (
                <TextField
                  label="Password"
                  placeholder="Your password"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  secureTextEntry={!showPassword}
                  rightElement={
                    <IconButton
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      icon={
                        showPassword ? (
                          <EyeOff size={18} color={colors.muted} />
                        ) : (
                          <Eye size={18} color={colors.muted} />
                        )
                      }
                      onPress={() => setShowPassword((v) => !v)}
                    />
                  }
                />
              )}
            />

            <Pressable
              onPress={() => router.push('/(auth)/forgot-password')}
              accessibilityRole="button"
              style={styles.forgotLink}
            >
              <Text style={[TYPOGRAPHY.label, { color: colors.primaryOlive, fontWeight: '600' }]}>
                Forgot password?
              </Text>
            </Pressable>

            <PrimaryButton
              label="Sign in"
              loading={submitting}
              onPress={handleLogin}
            />

            <Pressable
              onPress={() => {
                setServerError(null);
                setVerificationNotice(null);
                setMode('signup');
              }}
              accessibilityRole="button"
              accessibilityLabel="Don't have an account? Sign up"
              style={styles.modeSwitchLink}
            >
              <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
                Don’t have an account?{' '}
                <Text style={{ color: colors.primaryOlive, fontWeight: '600' }}>
                  Sign up
                </Text>
              </Text>
            </Pressable>
          </View>
        )}

        {googleConfigured ? (
          <SecondaryButton
            label="Continue with Google"
            onPress={() =>
              showToast({
                message: 'Google OAuth requires native client setup. Use email & password or Offline Workspace.',
                tone: 'warning',
              })
            }
          />
        ) : null}

        {!cloudConfigured ? (
          <View
            style={[
              styles.localBox,
              { backgroundColor: colors.secondarySurface, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600' }]}>
              Offline / Local-First Mode Available
            </Text>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              Supabase cloud keys are not set in `.env.local`. You can still use Morrow immediately with full local SQLite storage on this device.
            </Text>
            <SecondaryButton
              label="Continue on this device"
              onPress={handleLocalWorkspace}
              loading={submitting}
            />
          </View>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  modeSwitchLink: {
    minHeight: TOUCH_TARGET.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    gap: SPACING.base,
  },
  pwdHints: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: -SPACING.xs,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: TOUCH_TARGET.minHeight,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    minHeight: 36,
    justifyContent: 'center',
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: RADII.input,
    padding: SPACING.base,
  },
  localBox: {
    borderWidth: 1,
    borderRadius: RADII.surface,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
});
