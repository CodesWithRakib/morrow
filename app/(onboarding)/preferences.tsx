import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { FilterChip, PrimaryButton } from '@/design-system/components/Buttons';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { WorkType, WorkingStyle } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import {
  requestNotificationPermissionContextually,
  syncReminderSchedules,
} from '@/infrastructure/notifications/notificationScheduler';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';

const WORK_TYPE_OPTIONS: { value: WorkType; label: string }[] = [
  { value: 'developer', label: 'Developer' },
  { value: 'freelancer', label: 'Freelancer' },
  { value: 'both', label: 'Both' },
  { value: 'other', label: 'Other' },
];

const WORKING_STYLE_OPTIONS: { value: WorkingStyle; label: string }[] = [
  { value: 'deep_focus', label: 'Deep focus' },
  { value: 'client_retainers', label: 'Client work' },
  { value: 'mixed', label: 'Mixed schedule' },
  { value: 'flexible', label: 'Flexible' },
];

const TARGET_OPTIONS: { minutes: number | null; label: string }[] = [
  { minutes: null, label: 'No target' },
  { minutes: 240, label: '4h / day' },
  { minutes: 360, label: '6h / day' },
  { minutes: 480, label: '8h / day' },
];

export default function WorkPreferencesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const draft = useUiStore((s) => s.onboardingDraft);
  const updateDraft = useUiStore((s) => s.updateOnboardingDraft);
  const showToast = useUiStore((s) => s.showToast);

  const proceed = async () => {
    try {
      if (user) {
        await profileRepository.updateProfile(user.id, {
          work_type: draft.workType,
          working_style: draft.workingStyle,
          daily_target_minutes: draft.dailyTargetMinutes,
        });
        if (draft.dailyReminderEnabled) {
          const saved = await reminderRepository.upsert(user.id, 'daily_log', { enabled: true });
          const perm = await requestNotificationPermissionContextually().catch(() => 'denied' as const);
          if (perm === 'granted') {
            await syncReminderSchedules([saved]).catch(() => undefined);
          }
        }
        router.push('/(onboarding)/first-project');
      } else {
        router.push({ pathname: '/(auth)/auth', params: { mode: 'signup' } });
      }
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to save preferences.',
        tone: 'danger',
      });
    }
  };

  return (
    <ScreenContainer>
      <ScreenHeader
        rightSlot={
          <Pressable
            onPress={() =>
              router.push(
                user
                  ? '/(onboarding)/first-project'
                  : { pathname: '/(auth)/auth', params: { mode: 'signup' } }
              )
            }
            accessibilityRole="button"
            accessibilityLabel="Skip work preferences"
            style={styles.skipBtn}
          >
            <Text style={[TYPOGRAPHY.body, { color: colors.muted, fontWeight: '600' }]}>
              Skip
            </Text>
          </Pressable>
        }
      />

      <View style={styles.content}>
        <View pointerEvents="none" style={styles.subtleArt}>
          <BrandIllustration name="onboarding" width={240} height={110} />
        </View>

        <Text style={[TYPOGRAPHY.micro, { color: colors.muted, letterSpacing: 0.6 }]}>
          STEP 1 OF 2 · PREFERENCES
        </Text>
        <EditorialTitle
          title="How do you work?"
          subtitle="Optional details to tailor your Today summary and reports. Change anytime."
        />

        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Work type</Text>
          <View style={styles.chipGrid}>
            {WORK_TYPE_OPTIONS.map((opt) => (
              <FilterChip
                key={opt.value}
                label={opt.label}
                selected={draft.workType === opt.value}
                onPress={() => updateDraft({ workType: opt.value })}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Working style</Text>
          <View style={styles.chipGrid}>
            {WORKING_STYLE_OPTIONS.map((opt) => (
              <FilterChip
                key={opt.value}
                label={opt.label}
                selected={draft.workingStyle === opt.value}
                onPress={() => updateDraft({ workingStyle: opt.value })}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
            Daily tracking target (optional)
          </Text>
          <View style={styles.chipGrid}>
            {TARGET_OPTIONS.map((opt) => (
              <FilterChip
                key={opt.label}
                label={opt.label}
                selected={draft.dailyTargetMinutes === opt.minutes}
                onPress={() => updateDraft({ dailyTargetMinutes: opt.minutes })}
              />
            ))}
          </View>
        </View>

        <View
          style={[
            styles.reminderRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
              Gentle daily reminder
            </Text>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              Remind me to log or reflect at the end of my workday
            </Text>
          </View>
          <Switch
            value={draft.dailyReminderEnabled}
            onValueChange={(val) => updateDraft({ dailyReminderEnabled: val })}
            trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
            accessibilityLabel="Toggle daily reminder preference"
          />
        </View>

        <PrimaryButton label="Continue" onPress={proceed} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  skipBtn: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  content: {
    gap: SPACING.xl,
    paddingTop: SPACING.sm,
  },
  subtleArt: {
    alignItems: 'center',
    marginBottom: -SPACING.sm,
  },
  section: {
    gap: SPACING.sm,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.base,
    borderRadius: RADII.surface,
    borderWidth: 1,
  },
});
