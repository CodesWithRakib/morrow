import { Bell, BellOff, Clock, Globe, Send } from 'lucide-react-native';
import React from 'react';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { FilterChip, SecondaryButton } from '@/design-system/components/Buttons';
import { ErrorState, LoadingSkeleton } from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { useTimePickerPrompt } from '@/design-system/components/TimePickerField';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useNotificationSettingsController } from '@/features/notifications/useNotificationSettingsController';
import { useUiStore } from '@/features/shared/uiStore';
import { isTimeWithinQuietHours } from '@/infrastructure/notifications/notificationScheduler';
import {
  detectDeviceUses24Hour,
  formatClockTime,
  type TimeFormatPreference,
} from '@/shared/utils/dates';

const DAILY_TIMES = ['09:30', '17:00', '18:00', '20:00'];
const PENDING_TIMES = ['19:00', '20:30', '21:00'];
const QUIET_PRESETS = [
  { start: '21:00', end: '07:00' },
  { start: '22:00', end: '08:00' },
  { start: '23:00', end: '08:00' },
];

export default function NotificationPreferencesScreen() {
  const { colors } = useTheme();
  const timeFormat = useUiStore((s) => s.timeFormatPreference);
  const setTimeFormat = useUiStore((s) => s.setTimeFormatPreference);
  const { openTimePicker, timePickerElement } = useTimePickerPrompt();

  const {
    remindersQuery,
    dailyLog,
    pendingWork,
    permStatus,
    timezoneSummary,
    scheduledCount,
    sendingTest,
    persistError,
    updateReminder,
    updateQuietHours,
    handleSendTestNotification,
  } = useNotificationSettingsController();

  const dailyTime = dailyLog?.local_time ?? '18:00';
  const pendingTime = pendingWork?.local_time ?? '20:00';
  const quietEnabled = dailyLog?.quiet_hours_enabled ?? false;
  const quietStart = dailyLog?.quiet_start ?? '22:00';
  const quietEnd = dailyLog?.quiet_end ?? '08:00';

  const anyReminderEnabled = Boolean(dailyLog?.enabled || pendingWork?.enabled);
  const allPausedByQuietHours =
    anyReminderEnabled &&
    quietEnabled &&
    (!dailyLog?.enabled || isTimeWithinQuietHours(dailyTime, quietStart, quietEnd)) &&
    (!pendingWork?.enabled || isTimeWithinQuietHours(pendingTime, quietStart, quietEnd));

  const scheduleSummaryLabel = !anyReminderEnabled
    ? 'Disabled'
    : permStatus === 'denied'
      ? 'Paused — Android permission blocked'
      : allPausedByQuietHours
        ? 'Enabled — skipped inside quiet hours'
        : `${scheduledCount || ((dailyLog?.enabled ? 1 : 0) + (pendingWork?.enabled ? 1 : 0))} active in Android tray`;

  const systemPermissionLabel =
    permStatus === 'granted'
      ? 'Allowed'
      : permStatus === 'denied'
        ? 'Blocked in Android Settings'
        : 'Will ask on enable';

  const systemClockExample = detectDeviceUses24Hour() ? '24h' : '12h';
  const timeFormatOptions: { value: TimeFormatPreference; label: string }[] = [
    { value: 'system', label: `System (${systemClockExample})` },
    { value: '12h', label: '12-hour (AM/PM)' },
    { value: '24h', label: '24-hour' },
  ];

  return (
    <ScreenContainer>
      <ScreenHeader title="Notifications" />

      <View style={styles.content}>
        <EditorialTitle
          title="Calm reminders"
          subtitle="Scheduled reminders are delivered to your Android notification tray and briefly previewed if Morrow is open."
        />

        {persistError ? <ErrorState title="Save error" message={persistError} /> : null}

        {remindersQuery.isLoading ? (
          <LoadingSkeleton lines={4} />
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
                    Android blocked notification permission for Morrow. Open system settings to allow reminders in your notification tray.
                  </Text>
                  <SecondaryButton
                    label="Open system settings"
                    onPress={() => Linking.openSettings()}
                  />
                </View>
              </View>
            ) : null}

            {/* Notification Status & Delivery Clarity */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.statusHeader}>
                <Bell size={18} color={colors.primaryOlive} />
                <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600', flex: 1 }]}>
                  Delivery & Status
                </Text>
              </View>

              <View style={styles.statusGrid}>
                <View style={styles.statusRow}>
                  <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Where reminders appear</Text>
                  <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600', textAlign: 'right', flex: 1 }]}>
                    Android notification tray
                  </Text>
                </View>
                <View style={styles.statusRow}>
                  <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>System access</Text>
                  <Text
                    style={[
                      TYPOGRAPHY.label,
                      {
                        color: permStatus === 'denied' ? colors.warning : colors.foreground,
                        fontWeight: '600',
                        textAlign: 'right',
                        flex: 1,
                      },
                    ]}
                  >
                    {systemPermissionLabel}
                  </Text>
                </View>
                <View style={styles.statusRow}>
                  <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Schedule state</Text>
                  <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600', textAlign: 'right', flex: 1 }]}>
                    {scheduleSummaryLabel}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.timezoneBox,
                  { backgroundColor: colors.secondarySurface, borderColor: colors.border },
                ]}
              >
                <Globe size={16} color={colors.primaryOlive} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPOGRAPHY.label, TABULAR_NUMS_STYLE, { color: colors.foreground, fontWeight: '600' }]}>
                    {timezoneSummary.formatted}
                  </Text>
                  <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>
                    Using automatic device timezone. Schedules refresh automatically if your device timezone changes.
                  </Text>
                </View>
              </View>

              <SecondaryButton
                label="Send test notification"
                leftIcon={<Send size={16} color={colors.foreground} />}
                loading={sendingTest}
                onPress={() => void handleSendTestNotification()}
              />
            </View>

            {/* Time Display Format */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.statusHeader}>
                <Clock size={18} color={colors.primaryOlive} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                    Time format
                  </Text>
                  <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                    Applies to reminders, activity timestamps & time pickers (e.g. {formatClockTime('18:00', timeFormat)})
                  </Text>
                </View>
              </View>

              <View style={styles.chipRow}>
                {timeFormatOptions.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    selected={timeFormat === opt.value}
                    onPress={() => setTimeFormat(opt.value)}
                  />
                ))}
              </View>
            </View>

            {/* Daily Work Reminder */}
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
                    Gentle check-in at {formatClockTime(dailyTime, timeFormat)}
                  </Text>
                </View>
                <Switch
                  value={dailyLog?.enabled ?? false}
                  onValueChange={(val) => void updateReminder('daily_log', { enabled: val })}
                  trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
                  accessibilityLabel="Toggle daily work reminder"
                />
              </View>

              <View style={styles.chipRow}>
                {DAILY_TIMES.map((t) => (
                  <FilterChip
                    key={t}
                    label={formatClockTime(t, timeFormat)}
                    selected={dailyTime === t}
                    onPress={() => void updateReminder('daily_log', { local_time: t })}
                  />
                ))}
                <FilterChip
                  label={
                    DAILY_TIMES.includes(dailyTime)
                      ? 'Choose time...'
                      : `Custom · ${formatClockTime(dailyTime, timeFormat)}`
                  }
                  selected={!DAILY_TIMES.includes(dailyTime)}
                  onPress={() =>
                    openTimePicker({
                      title: 'Daily work reminder time',
                      value: dailyTime,
                      timeFormat,
                      onConfirm: (hhmm) => void updateReminder('daily_log', { local_time: hhmm }),
                    })
                  }
                />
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
                    Evening wrap-up prompt at {formatClockTime(pendingTime, timeFormat)}
                  </Text>
                </View>
                <Switch
                  value={pendingWork?.enabled ?? false}
                  onValueChange={(val) => void updateReminder('pending_work', { enabled: val })}
                  trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
                  accessibilityLabel="Toggle pending work reminder"
                />
              </View>

              <View style={styles.chipRow}>
                {PENDING_TIMES.map((t) => (
                  <FilterChip
                    key={t}
                    label={formatClockTime(t, timeFormat)}
                    selected={pendingTime === t}
                    onPress={() => void updateReminder('pending_work', { local_time: t })}
                  />
                ))}
                <FilterChip
                  label={
                    PENDING_TIMES.includes(pendingTime)
                      ? 'Choose time...'
                      : `Custom · ${formatClockTime(pendingTime, timeFormat)}`
                  }
                  selected={!PENDING_TIMES.includes(pendingTime)}
                  onPress={() =>
                    openTimePicker({
                      title: 'Pending work reminder time',
                      value: pendingTime,
                      timeFormat,
                      onConfirm: (hhmm) =>
                        void updateReminder('pending_work', { local_time: hhmm }),
                    })
                  }
                />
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
                    Skip scheduled reminders between {formatClockTime(quietStart, timeFormat)} and{' '}
                    {formatClockTime(quietEnd, timeFormat)}
                  </Text>
                </View>
                <Switch
                  value={quietEnabled}
                  onValueChange={(val) => void updateQuietHours({ quiet_hours_enabled: val })}
                  trackColor={{ false: colors.secondarySurface, true: colors.primaryOlive }}
                  accessibilityLabel="Toggle quiet hours"
                />
              </View>

              <View style={styles.chipRow}>
                {QUIET_PRESETS.map((q) => (
                  <FilterChip
                    key={`${q.start}-${q.end}`}
                    label={`${formatClockTime(q.start, timeFormat)} – ${formatClockTime(q.end, timeFormat)}`}
                    selected={quietStart === q.start && quietEnd === q.end}
                    onPress={() =>
                      void updateQuietHours({
                        quiet_start: q.start,
                        quiet_end: q.end,
                      })
                    }
                  />
                ))}
              </View>

              <View style={styles.customWindowRow}>
                <SecondaryButton
                  label={`Start: ${formatClockTime(quietStart, timeFormat)}`}
                  onPress={() =>
                    openTimePicker({
                      title: 'Quiet hours start time',
                      value: quietStart,
                      timeFormat,
                      onConfirm: (hhmm) => void updateQuietHours({ quiet_start: hhmm }),
                    })
                  }
                  style={{ flex: 1 }}
                />
                <SecondaryButton
                  label={`End: ${formatClockTime(quietEnd, timeFormat)}`}
                  onPress={() =>
                    openTimePicker({
                      title: 'Quiet hours end time',
                      value: quietEnd,
                      timeFormat,
                      onConfirm: (hhmm) => void updateQuietHours({ quiet_end: hhmm }),
                    })
                  }
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {timePickerElement}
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
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  statusGrid: {
    gap: SPACING.xs,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  timezoneBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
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
  customWindowRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
