import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/design-system/components/Buttons';
import { ScreenContainer } from '@/design-system/components/Layout';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { BrandMark } from '@/design-system/illustrations/BrandMark';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';

export default function WelcomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <ScreenContainer scroll={false}>
      <View pointerEvents="none" style={styles.bgDecor}>
        <BrandIllustration name="botanical-bg" width={260} height={260} />
      </View>

      <View style={styles.root}>
        <View style={styles.brandRow}>
          <BrandMark size={34} />
          <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>Morrow</Text>
        </View>

        <View style={styles.heroBlock}>
          <View style={styles.illustrationWrap}>
            <BrandIllustration name="welcome" width={260} height={180} />
          </View>
          <Text style={[TYPOGRAPHY.display, { color: colors.foreground }]}>
            Your work, remembered.
          </Text>
          <Text style={[TYPOGRAPHY.bodyLarge, { color: colors.muted }]}>
            Capture work moments in seconds, track time reliably offline, and turn your real activity into calm, honest reports.
          </Text>
        </View>

        <View style={styles.footer}>
          <PrimaryButton
            label="Get Started"
            onPress={() => router.push('/(onboarding)/preferences')}
            testID="welcome-get-started"
          />
          <Pressable
            onPress={() => router.push({ pathname: '/(auth)/auth', params: { mode: 'signin' } })}
            accessibilityRole="button"
            accessibilityLabel="I already have an account"
            style={styles.secondaryLink}
          >
            <Text style={[TYPOGRAPHY.body, { color: colors.primaryOlive, fontWeight: '600' }]}>
              I already have an account
            </Text>
          </Pressable>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  bgDecor: {
    position: 'absolute',
    top: -10,
    right: -30,
  },
  root: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  heroBlock: {
    gap: SPACING.base,
  },
  illustrationWrap: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  footer: {
    gap: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  secondaryLink: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
