import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertTriangle, Clock } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterChip, IconButton, PrimaryButton } from '@/design-system/components/Buttons';
import { ErrorState } from '@/design-system/components/Feedback';
import { TextArea, TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { useTimePickerPrompt } from '@/design-system/components/TimePickerField';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { manualActivitySchema } from '@/domain/schemas';
import { findOverlappingSessions } from '@/domain/services/intervals';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import {
  addDays,
  combineLocalDateAndTimeToIso,
  formatClockTime,
  formatTimeOfDay,
  toLocalDateString,
} from '@/shared/utils/dates';

export default function ManualTimeEntryScreen() {
  const { prefillTitle, prefillProjectId, prefillDate } = useLocalSearchParams<{
    prefillTitle?: string;
    prefillProjectId?: string;
    prefillDate?: string;
  }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const timeFormat = useUiStore((s) => s.timeFormatPreference);

  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { openTimePicker, timePickerElement } = useTimePickerPrompt();
  const todayStr = toLocalDateString();
  const yesterdayStr = addDays(todayStr, -1);

  const form = useForm({
    resolver: zodResolver(manualActivitySchema),
    defaultValues: {
      title: prefillTitle ?? '',
      projectId: prefillProjectId || null,
      activityDate:
        prefillDate && /^\d{4}-\d{2}-\d{2}$/.test(prefillDate)
          ? prefillDate
          : toLocalDateString(),
      entryMode: 'duration' as const,
      durationMinutes: 45,
      startTime: '09:00',
      endTime: '09:45',
      description: '',
      status: 'completed' as const,
      allowOverlap: false,
    },
  });

  const watchedDate = useWatch({ control: form.control, name: 'activityDate' });
  const watchedMode = useWatch({ control: form.control, name: 'entryMode' });
  const watchedStart = useWatch({ control: form.control, name: 'startTime' });
  const watchedEnd = useWatch({ control: form.control, name: 'endTime' });
  const watchedDuration = useWatch({ control: form.control, name: 'durationMinutes' });
  const allowOverlap = useWatch({ control: form.control, name: 'allowOverlap' });

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, 'active'],
    enabled: Boolean(user?.id),
    queryFn: () => projectRepository.listWithStats(user!.id, 'active'),
  });

  const dateSessionsQuery = useQuery({
    queryKey: ['sessions', user?.id, watchedDate],
    enabled: Boolean(user?.id) && /^\d{4}-\d{2}-\d{2}$/.test(watchedDate),
    queryFn: () => activityRepository.listSessionsForDate(user!.id, watchedDate),
  });

  const overlapConflicts = useMemo(() => {
    if (watchedMode !== 'time_range' || !watchedStart || !watchedEnd || watchedEnd <= watchedStart) {
      return [];
    }
    const startIso = combineLocalDateAndTimeToIso(watchedDate, watchedStart);
    const endIso = combineLocalDateAndTimeToIso(watchedDate, watchedEnd);
    return findOverlappingSessions(startIso, endIso, dateSessionsQuery.data ?? []);
  }, [watchedMode, watchedDate, watchedStart, watchedEnd, dateSessionsQuery.data]);

  const handleSave = form.handleSubmit(async (values) => {
    if (!user) return;
    if (overlapConflicts.length > 0 && !values.allowOverlap) {
      return;
    }

    setSubmitting(true);
    setSaveError(null);
    try {
      let startedAt: string | null = null;
      let endedAt: string | null = null;
      let durationSeconds = (values.durationMinutes ?? 0) * 60;

      if (values.entryMode === 'time_range' && values.startTime && values.endTime) {
        startedAt = combineLocalDateAndTimeToIso(values.activityDate, values.startTime);
        endedAt = combineLocalDateAndTimeToIso(values.activityDate, values.endTime);
        durationSeconds = Math.max(
          60,
          Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000)
        );
      }

      await activityRepository.createManualEntry(user.id, {
        title: values.title,
        projectId: values.projectId ?? null,
        activityDate: values.activityDate,
        description: values.description,
        status: values.status,
        startedAt,
        endedAt,
        durationSeconds,
      });

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['activities'] });
      void queryClient.invalidateQueries({ queryKey: ['today'] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void triggerSync();
      showToast({ message: 'Manual entry saved.', tone: 'success' });
      router.back();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Unable to save manual entry.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title="Manual Time Entry" />

      <View style={styles.content}>
        <EditorialTitle
          title="Log work session"
          subtitle="Record accurate duration or exact timestamps—including past dates."
        />

        {saveError ? <ErrorState message={saveError} /> : null}

        <Controller
          control={form.control}
          name="title"
          render={({ field, fieldState }) => (
            <TextField
              label="Activity title"
              placeholder="e.g., Client architecture call & notes"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />

        <Controller
          control={form.control}
          name="projectId"
          render={({ field }) => (
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Project (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
                <FilterChip
                  label="No project"
                  selected={!field.value}
                  onPress={() => field.onChange(null)}
                />
                {(projectsQuery.data ?? []).map((p) => (
                  <FilterChip
                    key={p.id}
                    label={p.name}
                    selected={field.value === p.id}
                    dotColor={resolveProjectColor(p.color, isDark)}
                    onPress={() => field.onChange(p.id)}
                  />
                ))}
              </ScrollView>
            </View>
          )}
        />

        <Controller
          control={form.control}
          name="activityDate"
          render={({ field, fieldState }) => (
            <View style={{ gap: SPACING.xs }}>
              <TextField
                label="Date (YYYY-MM-DD)"
                placeholder="2026-12-05"
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
              />
              <View style={styles.rowGap}>
                <FilterChip
                  label="Today"
                  selected={field.value === todayStr}
                  onPress={() => field.onChange(todayStr)}
                />
                <FilterChip
                  label="Yesterday"
                  selected={field.value === yesterdayStr}
                  onPress={() => field.onChange(yesterdayStr)}
                />
              </View>
            </View>
          )}
        />

        <Controller
          control={form.control}
          name="entryMode"
          render={({ field }) => (
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Time input method</Text>
              <View style={styles.rowGap}>
                <FilterChip
                  label="Duration (mins)"
                  selected={field.value === 'duration'}
                  onPress={() => field.onChange('duration')}
                />
                <FilterChip
                  label="Start & End time"
                  selected={field.value === 'time_range'}
                  onPress={() => field.onChange('time_range')}
                />
              </View>
            </View>
          )}
        />

        {watchedMode === 'duration' ? (
          <View style={{ gap: SPACING.sm }}>
            <Controller
              control={form.control}
              name="durationMinutes"
              render={({ field, fieldState }) => (
                <TextField
                  label="Duration (minutes)"
                  keyboardType="number-pad"
                  value={field.value ? String(field.value) : ''}
                  onChangeText={(t) => {
                    const digits = t.replace(/[^0-9]/g, '');
                    field.onChange(digits ? Number.parseInt(digits, 10) : 0);
                  }}
                  error={fieldState.error?.message}
                />
              )}
            />
            <View style={styles.rowGap}>
              {[15, 30, 60, 90, 120].map((m) => (
                <FilterChip
                  key={m}
                  label={m >= 60 ? `${m / 60}h` : `${m}m`}
                  selected={watchedDuration === m}
                  onPress={() => form.setValue('durationMinutes', m)}
                />
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.timeRangeRow}>
            <View style={styles.timeRangeCol}>
              <Controller
                control={form.control}
                name="startTime"
                render={({ field, fieldState }) => (
                  <TextField
                    label={`Start · ${formatClockTime(watchedStart || '09:00', timeFormat)}`}
                    placeholder="09:00"
                    value={field.value ?? ''}
                    onChangeText={field.onChange}
                    error={fieldState.error?.message}
                    rightElement={
                      <IconButton
                        accessibilityLabel="Pick start time"
                        icon={<Clock size={18} color={colors.muted} />}
                        onPress={() =>
                          openTimePicker({
                            title: 'Select start time',
                            value: watchedStart || '09:00',
                            timeFormat,
                            onConfirm: (hhmm) =>
                              form.setValue('startTime', hhmm, {
                                shouldDirty: true,
                                shouldValidate: true,
                              }),
                          })
                        }
                      />
                    }
                  />
                )}
              />
            </View>
            <View style={styles.timeRangeCol}>
              <Controller
                control={form.control}
                name="endTime"
                render={({ field, fieldState }) => (
                  <TextField
                    label={`End · ${formatClockTime(watchedEnd || '09:45', timeFormat)}`}
                    placeholder="10:30"
                    value={field.value ?? ''}
                    onChangeText={field.onChange}
                    error={fieldState.error?.message}
                    rightElement={
                      <IconButton
                        accessibilityLabel="Pick end time"
                        icon={<Clock size={18} color={colors.muted} />}
                        onPress={() =>
                          openTimePicker({
                            title: 'Select end time',
                            value: watchedEnd || '09:45',
                            timeFormat,
                            onConfirm: (hhmm) =>
                              form.setValue('endTime', hhmm, {
                                shouldDirty: true,
                                shouldValidate: true,
                              }),
                          })
                        }
                      />
                    }
                  />
                )}
              />
            </View>
          </View>
        )}

        {overlapConflicts.length > 0 ? (
          <View
            style={[
              styles.conflictCard,
              { backgroundColor: colors.surface, borderColor: colors.warning },
            ]}
          >
            <View style={styles.conflictHeader}>
              <AlertTriangle size={18} color={colors.warning} />
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600', flex: 1 }]}>
                Overlaps {overlapConflicts.length} existing session
                {overlapConflicts.length > 1 ? 's' : ''}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              Existing window: {formatTimeOfDay(overlapConflicts[0]!.startedAt, timeFormat)} –{' '}
              {formatTimeOfDay(overlapConflicts[0]!.endedAt, timeFormat)}. Totals automatically merge overlaps, or adjust your times above.
            </Text>
            <Pressable
              onPress={() => form.setValue('allowOverlap', !allowOverlap)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: allowOverlap }}
              style={styles.overrideBtn}
            >
              <Text style={[TYPOGRAPHY.label, { color: colors.primaryOlive, fontWeight: '700' }]}>
                {allowOverlap ? '✓ Intentional overlap confirmed' : 'Tap to confirm intentional overlap'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <Controller
          control={form.control}
          name="status"
          render={({ field }) => (
            <View style={styles.rowGap}>
              <FilterChip
                label="Completed"
                selected={field.value === 'completed'}
                onPress={() => field.onChange('completed')}
              />
              <FilterChip
                label="In progress"
                selected={field.value === 'in_progress'}
                onPress={() => field.onChange('in_progress')}
              />
            </View>
          )}
        />

        <Controller
          control={form.control}
          name="description"
          render={({ field, fieldState }) => (
            <TextArea
              label="Description (optional)"
              placeholder="Notes on outcomes or decisions..."
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />

        {overlapConflicts.length > 0 && !allowOverlap ? (
          <Text style={[TYPOGRAPHY.label, { color: colors.warning }]}>
            Confirm intentional overlap above or adjust your timestamps to enable saving.
          </Text>
        ) : null}

        <PrimaryButton
          label="Save work entry"
          loading={submitting}
          disabled={overlapConflicts.length > 0 && !allowOverlap}
          onPress={handleSave}
        />
      </View>

      {timePickerElement}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.base,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  timeRangeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  timeRangeCol: {
    flexGrow: 1,
    flexBasis: 145,
    minWidth: 145,
  },
  conflictCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.xs,
  },
  conflictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  overrideBtn: {
    minHeight: 44,
    justifyContent: 'center',
  },
});
