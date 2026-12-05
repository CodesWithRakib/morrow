import { zodResolver } from '@hookform/resolvers/zod';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { IconButton, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { ErrorState } from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { BrandMark } from '@/design-system/illustrations/BrandMark';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { resetPasswordSchema, type ResetPasswordFormValues } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { extractAuthCallbackParams } from '@/infrastructure/auth/authRedirect';
import { authService } from '@/infrastructure/auth/authSession';

type RecoveryState = 'verifying' | 'ready' | 'updated' | 'invalid';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<Record<string, string | string[]>>();
  const linkingUrl = Linking.useLinkingURL();
  const { colors } = useTheme();
  const { refreshSession } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const [recoveryState, setRecoveryState] = useState<RecoveryState>('verifying');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const processedKeyRef = useRef<string | null>(null);

  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  });

  const pwdValue = useWatch({ control: form.control, name: 'password' });

  useEffect(() => {
    const parsed = extractAuthCallbackParams(routeParams, linkingUrl);
    const dedupKey = JSON.stringify({
      code: parsed.code,
      tokenHash: parsed.tokenHash,
      error: parsed.error,
      errorCode: parsed.errorCode,
      accessToken: Boolean(parsed.accessToken),
    });

    if (processedKeyRef.current === dedupKey) {
      return;
    }
    processedKeyRef.current = dedupKey;

    let active = true;
    void (async () => {
      try {
        await authService.completeAuthCallback(parsed);
        const session = await authService.getCurrentSupabaseSession();
        if (!active) return;

        if (!session) {
          setRecoveryState('invalid');
          setLinkError(
            'Your recovery session could not be verified. Request a new password reset link.'
          );
          return;
        }
        setRecoveryState('ready');
      } catch (e) {
        if (!active) return;
        setRecoveryState('invalid');
        setLinkError(
          e instanceof Error
            ? e.message
            : 'This password recovery link has expired or is invalid.'
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [routeParams, linkingUrl]);

  const handleUpdatePassword = form.handleSubmit(async (values) => {
    setSubmitError(null);
    setSubmitting(true);
    try {
      await authService.updatePassword(values.password);
      await authService.signOut();
      await refreshSession();
      setRecoveryState('updated');
      showToast({
        message: 'Password updated. Sign in with your new password.',
        tone: 'success',
      });
    } catch (e) {
      setSubmitError(
        e instanceof Error ? e.message : 'Unable to update your password.'
      );
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader showBack={false} rightSlot={<BrandMark size={28} />} />

      <View style={styles.content}>
        {recoveryState === 'verifying' ? (
          <View style={styles.centerBlock}>
            <ActivityIndicator size="large" color={colors.primaryOlive} />
            <EditorialTitle
              title="Validating recovery link"
              subtitle="Confirming your password reset session..."
            />
          </View>
        ) : recoveryState === 'invalid' ? (
          <View style={styles.section}>
            <EditorialTitle
              title="Recovery link expired"
              subtitle="For your security, password reset links are single-use and time-limited."
            />
            <ErrorState
              title="Cannot reset password"
              message={
                linkError ??
                'This recovery link is invalid or has already been used.'
              }
            />
            <PrimaryButton
              label="Request a new reset link"
              onPress={() => router.replace('/(auth)/forgot-password')}
            />
            <SecondaryButton
              label="Back to Sign In"
              onPress={() => router.replace('/(auth)/auth')}
            />
          </View>
        ) : recoveryState === 'updated' ? (
          <View style={styles.centerBlock}>
            <BrandIllustration name="saved" width={120} height={120} />
            <EditorialTitle
              title="Password updated"
              subtitle="Your new password is saved. Sign in to return to your work ledger."
            />
            <View style={{ width: '100%', marginTop: SPACING.md }}>
              <PrimaryButton
                label="Sign in"
                onPress={() => router.replace('/(auth)/auth')}
              />
            </View>
          </View>
        ) : (
          <View style={styles.section}>
            <EditorialTitle
              title="Choose a new password"
              subtitle="Set a strong password for your Morrow account."
            />

            {submitError ? (
              <ErrorState title="Password update failed" message={submitError} />
            ) : null}

            <Controller
              control={form.control}
              name="password"
              render={({ field, fieldState }) => (
                <TextField
                  label="New password"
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
              control={form.control}
              name="confirmPassword"
              render={({ field, fieldState }) => (
                <TextField
                  label="Confirm new password"
                  placeholder="Repeat new password"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  secureTextEntry={!showPassword}
                />
              )}
            />

            <PrimaryButton
              label="Update password"
              loading={submitting}
              onPress={handleUpdatePassword}
            />
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    paddingTop: SPACING.md,
  },
  centerBlock: {
    alignItems: 'center',
    gap: SPACING.base,
    paddingTop: SPACING['2xl'],
  },
  section: {
    gap: SPACING.base,
    borderRadius: RADII.surface,
  },
  pwdHints: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: -SPACING.xs,
  },
});
