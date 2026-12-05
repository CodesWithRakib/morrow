import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { FilterChip, SecondaryButton } from '@/design-system/components/Buttons';
import { ErrorState, LoadingSkeleton } from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ReminderType } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import {
  getNotificationPermissionStatus,
  requestNotificationPermissionContextually,
  syncReminderSchedules,
} from '@/infrastructure/notifications/notificationScheduler';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';

const DAILY_TIMES = ['09:30', '17:00', '18:00', '20:00'];
const PENDING_TIMES = ['19:00', '20:30', '21:00'];

export default function NotificationPreferencesScreen() {
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const [permStatus, setPermStatus] = useState<'granted' | 'denied' | 'undetermined'>(
    'undetermined'
  );

  useEffect(() => {
    void getNotificationPermissionStatus().then(setPermStatus);
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void getNotificationPermissionStatus().then(setPermStatus);
      }
    });
    return () => sub.remove();
  }, []);

  const remindersQuery = useQuery({
    queryKey: ['reminders', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => reminderRepository.list(user!.id),
  });

  const reminders = remindersQuery.data ?? [];
  const dailyLog = reminders.find((r) => r.type === 'daily_log');
  const pendingWork = reminders.find((r) => r.type === 'pending_work');

  const updateReminder = async (
    type: ReminderType,
    patch: Partial<{
      enabled: boolean;
      local_time: string;
      quiet_hours_enabled: boolean;
      quiet_start: string;
      quiet_end: string;
    }>
  ) => {
    if (!user) return;

    try {
      if (patch.enabled) {
        if (permStatus === 'denied') {
          showToast({
            message: 'Enable notifications in Android system settings first.',
            tone: 'warning',
          });
          return;
        }
        if (permStatus === 'undetermined') {
          const result = await requestNotificationPermissionContextually();
          setPermStatus(result);
          if (result === 'denied') {
            showToast({
              message: 'Permission declined. You can enable it anytime in system settings.',
              tone: 'default',
            });
            return;
          }
        }
      }

      await reminderRepository.upsert(user.id, type, patch);
      const updatedList = await reminderRepository.list(user.id);
      await syncReminderSchedules(updatedList);
      void queryClient.invalidateQueries({ queryKey: ['reminders', user.id] });
      void triggerSync();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to update reminder settings.',
        tone: 'danger',
      });
    }
  };

  const quietEnabled = dailyLog?.quiet_hours_enabled ?? false;
  const quietStart = dailyLog?.quiet_start ?? '22:00';
  const quietEnd = dailyLog?.quiet_end ?? '08:00';

  return (
    <ScreenContainer>
      <ScreenHeader title="Notifications" />

      <View style={styles.content}>
        <EditorialTitle
          title="Calm reminders"
          subtitle="Optional nudges to capture your work—never spammy."
        />

        {remindersQuery.isLoading ? (
          <LoadingSkeleton lines={3} />
        ) : remindersQuery.isError ? (
          <ErrorState
            message="Could not load notification preferences."
            onRetry={() => remindersQuery.refetch()}
          />
        ) : (
          <>

        {permStatus === 'denied' ? (
          <View
            style={[
              styles.permCard,
              { backgroundColor: colors.surface, borderColor: colors.warning },
            ]}
          >
            <BellOff size={20} color={colors.warning} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                Notifications are turned off
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                Android blocked notification permission. Open system settings to re-enable reminders for Morrow.
              </Text>
              <SecondaryButton
                label="Open system settings"
                onPress={() => Linking.openSettings()}
              />
            </View>
          </View>
        ) : null}

        {/* Daily Reminder */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                Daily work reminder
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                Gentle check-in to record your day
              </Text>
            </View>
            <Switch
              value={dailyLog?.enabled ?? false}
              onValueChange={(val) => updateReminder('daily_log', { enabled: val })}
              trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
              accessibilityLabel="Toggle daily work reminder"
            />
          </View>

          <View style={styles.chipRow}>
            {DAILY_TIMES.map((t) => (
              <FilterChip
                key={t}
                label={t}
                selected={(dailyLog?.local_time ?? '18:00') === t}
                onPress={() => updateReminder('daily_log', { local_time: t })}
              />
            ))}
          </View>
        </View>

        {/* Pending Work Reminder */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                Pending work & reflection reminder
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                Evening wrap-up prompt
              </Text>
            </View>
            <Switch
              value={pendingWork?.enabled ?? false}
              onValueChange={(val) => updateReminder('pending_work', { enabled: val })}
              trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
              accessibilityLabel="Toggle pending work reminder"
            />
          </View>

          <View style={styles.chipRow}>
            {PENDING_TIMES.map((t) => (
              <FilterChip
                key={t}
                label={t}
                selected={(pendingWork?.local_time ?? '20:00') === t}
                onPress={() => updateReminder('pending_work', { local_time: t })}
              />
            ))}
          </View>
        </View>

        {/* Quiet Hours */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                Quiet hours
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                Skip scheduled reminders between {quietStart} and {quietEnd}
              </Text>
            </View>
            <Switch
              value={quietEnabled}
              onValueChange={async (val) => {
                await updateReminder('daily_log', { quiet_hours_enabled: val });
                await updateReminder('pending_work', { quiet_hours_enabled: val });
              }}
              trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
              accessibilityLabel="Toggle quiet hours"
            />
          </View>

          <View style={styles.chipRow}>
            {[
              { label: '21:00 – 07:00', start: '21:00', end: '07:00' },
              { label: '22:00 – 08:00', start: '22:00', end: '08:00' },
              { label: '23:00 – 08:00', start: '23:00', end: '08:00' },
            ].map((q) => (
              <FilterChip
                key={q.label}
                label={q.label}
                selected={quietStart === q.start && quietEnd === q.end}
                onPress={async () => {
                  await updateReminder('daily_log', {
                    quiet_start: q.start,
                    quiet_end: q.end,
                  });
                  await updateReminder('pending_work', {
                    quiet_start: q.start,
                    quiet_end: q.end,
                  });
                }}
              />
            ))}
          </View>
        </View>
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.lg },
  permCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
  },
  card: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
});
