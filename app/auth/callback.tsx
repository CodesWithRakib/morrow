import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { ErrorState } from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { BrandMark } from '@/design-system/illustrations/BrandMark';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { extractAuthCallbackParams } from '@/infrastructure/auth/authRedirect';
import { authService } from '@/infrastructure/auth/authSession';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';

type CallbackStatus = 'verifying' | 'success' | 'error';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<Record<string, string | string[]>>();
  const linkingUrl = Linking.useLinkingURL();
  const { colors } = useTheme();
  const { refreshSession } = useAuth();
  const onboardingDraft = useUiStore((s) => s.onboardingDraft);
  const showToast = useUiStore((s) => s.showToast);

  const [status, setStatus] = useState<CallbackStatus>('verifying');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const processedKeyRef = useRef<string | null>(null);

  const navigateNext = useCallback(async () => {
    router.replace('/');
  }, [router]);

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
        const result = await authService.completeAuthCallback(parsed);
        if (!active) return;

        await profileRepository.updateProfile(result.user.id, {
          work_type: onboardingDraft.workType,
          working_style: onboardingDraft.workingStyle,
          daily_target_minutes: onboardingDraft.dailyTargetMinutes,
        });
        if (onboardingDraft.dailyReminderEnabled) {
          await reminderRepository.upsert(result.user.id, 'daily_log', { enabled: true });
        }

        await refreshSession();
        if (!active) return;

        setStatus('success');
        showToast({ message: 'Email verified. Welcome to Morrow.', tone: 'success' });
      } catch (e) {
        if (!active) return;
        setStatus('error');
        setErrorMessage(
          e instanceof Error
            ? e.message
            : 'Unable to verify this link. It may have expired or already been used.'
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [
    routeParams,
    linkingUrl,
    refreshSession,
    onboardingDraft.workType,
    onboardingDraft.workingStyle,
    onboardingDraft.dailyTargetMinutes,
    onboardingDraft.dailyReminderEnabled,
    showToast,
  ]);

  return (
    <ScreenContainer scroll={false}>
      <ScreenHeader showBack={false} rightSlot={<BrandMark size={28} />} />

      <View style={styles.root}>
        {status === 'verifying' ? (
          <View style={styles.centerBlock}>
            <ActivityIndicator size="large" color={colors.primaryOlive} />
            <EditorialTitle
              title="Verifying your email"
              subtitle="Confirming your Morrow account securely..."
            />
          </View>
        ) : status === 'success' ? (
          <View style={styles.centerBlock}>
            <BrandIllustration name="saved" width={120} height={120} />
            <EditorialTitle
              title="Email verified"
              subtitle="Your account is confirmed and ready to remember your work."
            />
            <View style={{ width: '100%', marginTop: SPACING.md }}>
              <PrimaryButton label="Continue to Morrow" onPress={navigateNext} />
            </View>
          </View>
        ) : (
          <View style={styles.errorBlock}>
            <EditorialTitle
              title="Verification link issue"
              subtitle="We could not complete your email verification with this link."
            />
            <View
              style={[
                styles.errorPanel,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <ErrorState
                title="Link expired or invalid"
                message={
                  errorMessage ??
                  'This verification link has expired or was already used.'
                }
              />
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                Return to Sign In to request a fresh confirmation email on this device.
              </Text>
              <PrimaryButton
                label="Back to Sign In"
                onPress={() => router.replace('/(auth)/auth')}
              />
              <SecondaryButton
                label="Open Welcome"
                onPress={() => router.replace('/(onboarding)/welcome')}
              />
            </View>
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: SPACING.xl,
  },
  centerBlock: {
    alignItems: 'center',
    gap: SPACING.base,
  },
  errorBlock: {
    gap: SPACING.lg,
  },
  errorPanel: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
  },
});
