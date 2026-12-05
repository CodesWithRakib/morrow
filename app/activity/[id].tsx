import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Copy, Edit3, Play, Share2, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { IconButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { DurationText, SectionHeading } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';
import { formatDurationCompact, formatFullDate, formatTimeOfDay } from '@/shared/utils/dates';

export default function ActivityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const timeFormat = useUiStore((s) => s.timeFormatPreference);

  const [confirmDelete, setConfirmDelete] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['activities', 'detail', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () => activityRepository.getById(user!.id, id!),
  });

  const activity = detailQuery.data;

  const buildShareSummary = () => {
    if (!activity) return '';
    const lines = [
      activity.title,
      `Date: ${formatFullDate(activity.activity_date)}`,
      activity.project ? `Project: ${activity.project.name}` : null,
      activity.total_duration_seconds > 0
        ? `Duration: ${formatDurationCompact(activity.total_duration_seconds)}`
        : null,
      activity.description ? `\n${activity.description}` : null,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(buildShareSummary());
      showToast({ message: 'Activity details copied.', tone: 'success' });
    } catch {
      showToast({ message: 'Unable to copy to clipboard.', tone: 'danger' });
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: buildShareSummary() });
    } catch {
      showToast({ message: 'Unable to open share dialog.', tone: 'danger' });
    }
  };

  const handleStartTimerForActivity = async () => {
    if (!user || !activity) return;
    try {
      await timerRepository.startNewTimer(user.id, {
        title: activity.title,
        projectId: activity.project_id,
        existingActivityId: activity.id,
      });
      queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
      router.push('/timer');
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'A timer is already running.',
        tone: 'warning',
      });
    }
  };

  const handleDelete = async () => {
    if (!user || !activity) return;
    setConfirmDelete(false);
    try {
      await activityRepository.softDelete(user.id, activity.id);
      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['today'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      triggerSync();
      showToast({
        message: 'Activity deleted.',
        tone: 'default',
        actionLabel: 'Undo',
        onAction: async () => {
          try {
            await activityRepository.restoreDeleted(user.id, activity.id);
            queryClient.invalidateQueries({ queryKey: ['activities'] });
            queryClient.invalidateQueries({ queryKey: ['today'] });
            queryClient.invalidateQueries({ queryKey: ['projects'] });
            queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
            queryClient.invalidateQueries({ queryKey: ['reports'] });
            triggerSync();
          } catch {
            showToast({ message: 'Unable to restore activity.', tone: 'danger' });
          }
        },
      });
      router.back();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to delete activity.',
        tone: 'danger',
      });
    }
  };

  return (
    <ScreenContainer>
      <ScreenHeader
        rightSlot={
          activity ? (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <IconButton
                accessibilityLabel="Copy details"
                icon={<Copy size={19} color={colors.foreground} />}
                onPress={handleCopy}
              />
              <IconButton
                accessibilityLabel="Share details"
                icon={<Share2 size={19} color={colors.foreground} />}
                onPress={handleShare}
              />
              <IconButton
                accessibilityLabel="Edit activity"
                icon={<Edit3 size={19} color={colors.foreground} />}
                onPress={() => router.push(`/activity/edit/${activity.id}`)}
              />
            </View>
          ) : null
        }
      />

      {detailQuery.isLoading ? (
        <LoadingSkeleton lines={4} />
      ) : detailQuery.isError ? (
        <ErrorState
          message="Could not load activity details."
          onRetry={() => detailQuery.refetch()}
        />
      ) : !activity ? (
        <EmptyState
          illustration="empty-journal"
          title="Activity not found"
          description="It may have been deleted."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <View style={styles.content}>
          <View style={styles.badgeRow}>
            {activity.project ? (
              <View style={[styles.pill, { backgroundColor: colors.secondarySurface }]}>
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: resolveProjectColor(activity.project.color, isDark),
                  }}
                />
                <Text style={[TYPOGRAPHY.label, { color: colors.foreground }]}>
                  {activity.project.name}
                </Text>
              </View>
            ) : null}
            <View style={[styles.pill, { backgroundColor: colors.secondarySurface }]}>
              <Text
                style={[
                  TYPOGRAPHY.label,
                  {
                    color:
                      activity.status === 'completed'
                        ? colors.success
                        : colors.clayAccent,
                  },
                ]}
              >
                {activity.status === 'completed' ? 'Completed' : 'In Progress'}
              </Text>
            </View>
          </View>

          <Text style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>
            {activity.title}
          </Text>

          <View
            style={[
              styles.metaCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.metaItem}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Date</Text>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                {formatFullDate(activity.activity_date)}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Tracked time</Text>
              <DurationText
                seconds={activity.total_duration_seconds}
                variant="h3"
                color={colors.foreground}
              />
            </View>
          </View>

          {activity.description ? (
            <View style={{ gap: SPACING.xs }}>
              <SectionHeading title="Notes" />
              <Text style={[TYPOGRAPHY.bodyLarge, { color: colors.foreground }]}>
                {activity.description}
              </Text>
            </View>
          ) : null}

          <View style={{ gap: SPACING.sm }}>
            <SectionHeading
              title={`Time Sessions (${activity.sessions.length})`}
              rightSlot={
                <SecondaryButton
                  label="Start timer"
                  leftIcon={<Play size={14} color={colors.primaryOlive} />}
                  onPress={handleStartTimerForActivity}
                  style={{ minHeight: 36, paddingHorizontal: 12, paddingVertical: 6 }}
                />
              }
            />
            {activity.sessions.length === 0 ? (
              <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
                Logged as a quick work note without a time session.
              </Text>
            ) : (
              activity.sessions.map((s) => (
                <View
                  key={s.id}
                  style={[
                    styles.sessionRow,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                      {s.source === 'timer' ? 'Timer session' : 'Manual entry'}
                    </Text>
                    <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                      {s.started_at && s.ended_at
                        ? `${formatTimeOfDay(s.started_at, timeFormat)} – ${formatTimeOfDay(s.ended_at, timeFormat)}`
                        : 'Duration-only log'}
                    </Text>
                  </View>
                  <DurationText seconds={s.duration_seconds} variant="h3" />
                </View>
              ))
            )}
          </View>

          <SecondaryButton
            label="Delete activity"
            leftIcon={<Trash2 size={16} color={colors.danger} />}
            onPress={() => setConfirmDelete(true)}
            style={{ marginTop: SPACING.lg }}
          />
        </View>
      )}

      <ConfirmDialog
        visible={confirmDelete}
        title="Delete this activity?"
        message="This removes the activity and its time sessions from your reports and journal. You can undo right after deleting."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  metaCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  metaItem: {
    gap: 4,
  },
  sessionRow: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
