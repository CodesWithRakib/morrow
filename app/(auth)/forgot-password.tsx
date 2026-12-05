import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/design-system/components/Buttons';
import { ErrorState } from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { forgotPasswordSchema, type ForgotPasswordFormValues } from '@/domain/schemas';
import { authService } from '@/infrastructure/auth/authSession';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const handleReset = form.handleSubmit(async ({ email }) => {
    setError(null);
    setSubmitting(true);
    try {
      await authService.sendPasswordReset(email);
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send reset email.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader />
      <View style={styles.content}>
        <EditorialTitle
          title="Reset password"
          subtitle="Enter your account email and we will send recovery instructions when email delivery is enabled."
        />

        {error ? <ErrorState message={error} /> : null}

        {sent ? (
          <View
            style={[
              styles.sentCard,
              { backgroundColor: colors.surface, borderColor: colors.success },
            ]}
          >
            <Text style={[TYPOGRAPHY.bodyLarge, { color: colors.foreground }]}>
              Recovery link sent. Check your inbox and return to sign in.
            </Text>
            <PrimaryButton label="Back to sign in" onPress={() => router.back()} />
          </View>
        ) : (
          <View style={{ gap: SPACING.base }}>
            <Controller
              control={form.control}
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
            <PrimaryButton
              label="Send recovery link"
              loading={submitting}
              onPress={handleReset}
            />
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.xl,
    paddingTop: SPACING.sm,
  },
  sentCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.base,
  },
});
