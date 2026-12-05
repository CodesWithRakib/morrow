import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertTriangle,
  BookHeart,
  ChevronRight,
  Pause,
  Play,
  Search,
  User,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  SyncIndicator,
} from '@/design-system/components/Feedback';
import { ActivityRow } from '@/design-system/components/Lists';
import {
  DurationText,
  SectionHeading,
  TimerDisplay,
} from '@/design-system/components/Typography';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import { calculateNonOverlappingTrackedSeconds } from '@/domain/services/intervals';
import {
  computeSessionElapsed,
  isSessionPotentiallyAbandoned,
} from '@/domain/services/timerEngine';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { dailyNoteRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';
import {
  formatDurationCompact,
  formatFullDate,
  getTimeGreeting,
  toLocalDateString,
} from '@/shared/utils/dates';

export default function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user, profile, syncStatus, pendingOutboxCount, triggerSync } = useAuth();
  const openCaptureSheet = useUiStore((s) => s.openCaptureSheet);
  const showToast = useUiStore((s) => s.showToast);

  const todayStr = toLocalDateString();
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activitiesQuery = useQuery({
    queryKey: ['today', user?.id, todayStr],
    enabled: Boolean(user?.id),
    queryFn: () => activityRepository.listByDate(user!.id, todayStr),
  });

  const activeTimerQuery = useQuery({
    queryKey: ['activeTimer', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => timerRepository.getActiveTimer(user!.id),
  });

  const reflectionQuery = useQuery({
    queryKey: ['dailyNote', user?.id, todayStr],
    enabled: Boolean(user?.id),
    queryFn: () => dailyNoteRepository.getByDate(user!.id, todayStr),
  });

  const userId = user?.id;

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
      if (!userId) return;
      void queryClient.invalidateQueries({ queryKey: ['today', userId, todayStr] });
      void queryClient.invalidateQueries({ queryKey: ['activeTimer', userId] });
      void queryClient.invalidateQueries({ queryKey: ['dailyNote', userId, todayStr] });
    }, [queryClient, todayStr, userId])
  );

  const activeCtx = activeTimerQuery.data;
  useEffect(() => {
    if (!activeCtx || activeCtx.session.status !== 'running') return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeCtx]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await triggerSync();
      await Promise.all([
        activitiesQuery.refetch(),
        activeTimerQuery.refetch(),
        reflectionQuery.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const todayActivities = activitiesQuery.data ?? [];
  const allCompletedSessions = todayActivities.flatMap((a) => a.sessions);
  const trackedStats = calculateNonOverlappingTrackedSeconds(allCompletedSessions);

  const targetMinutes = profile?.daily_target_minutes ?? null;
  const targetSeconds = targetMinutes ? targetMinutes * 60 : null;
  const progressRatio =
    targetSeconds && targetSeconds > 0
      ? Math.min(1, trackedStats.totalSeconds / targetSeconds)
      : 0;

  const activeElapsed = activeCtx
    ? computeSessionElapsed(activeCtx.session, nowMs).elapsedSeconds
    : 0;
  const abandonedWarning = activeCtx
    ? isSessionPotentiallyAbandoned(activeCtx.session, nowMs)
    : false;

  const handleToggleTimer = async () => {
    if (!user || !activeCtx) return;
    if (activeCtx.session.status === 'running') {
      await timerRepository.pause(user.id);
      showToast({ message: 'Timer paused.', tone: 'default' });
    } else {
      await timerRepository.resume(user.id);
      showToast({ message: 'Timer resumed.', tone: 'success' });
    }
    queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
  };

  const reflection = reflectionQuery.data;
  const hasReflection = Boolean(
    reflection &&
      (reflection.went_well.trim() ||
        reflection.needs_attention.trim() ||
        reflection.general_note.trim())
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View pointerEvents="none" style={styles.bgDecor}>
        <BrandIllustration name="botanical-bg" width={220} height={220} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 104 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primaryOlive}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Top Bar */}
          <View style={styles.topRow}>
            <SyncIndicator
              status={syncStatus}
              pendingCount={pendingOutboxCount}
              onPress={() => {
                triggerSync();
                showToast({ message: 'Checking sync status...', tone: 'default' });
              }}
            />
            <View style={styles.topActions}>
              <IconButton
                accessibilityLabel="Search work history"
                variant="surface"
                icon={<Search size={20} color={colors.foreground} />}
                onPress={() => router.push('/search')}
              />
              <IconButton
                accessibilityLabel="Open profile and settings"
                variant="surface"
                icon={<User size={20} color={colors.foreground} />}
                onPress={() => router.push('/settings')}
              />
            </View>
          </View>

          {/* Editorial Greeting */}
          <View style={styles.greetingBlock}>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              {formatFullDate(todayStr)}
            </Text>
            <Text style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>
              {getTimeGreeting()}
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
              Your work, one moment at a time.
            </Text>
          </View>

          {/* Daily Summary Surface */}
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.summaryTop}>
              <View style={{ gap: 2 }}>
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                  Tracked today
                </Text>
                <DurationText
                  seconds={trackedStats.totalSeconds}
                  variant="h2"
                  color={colors.foreground}
                />
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                  Recorded
                </Text>
                <Text style={[TYPOGRAPHY.h3, TABULAR_NUMS_STYLE, { color: colors.foreground }]}>
                  {todayActivities.length}{' '}
                  {todayActivities.length === 1 ? 'moment' : 'moments'}
                </Text>
              </View>
            </View>

            {targetSeconds ? (
              <View style={{ gap: 6 }}>
                <View style={[styles.progressTrack, { backgroundColor: colors.secondarySurface }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: colors.primaryOlive,
                        width: `${Math.round(progressRatio * 100)}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={[TYPOGRAPHY.micro, TABULAR_NUMS_STYLE, { color: colors.muted }]}>
                  Daily goal: {formatDurationCompact(trackedStats.totalSeconds)} of{' '}
                  {formatDurationCompact(targetSeconds)}
                </Text>
              </View>
            ) : null}

            {trackedStats.hadOverlap ? (
              <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>
                Overlapping sessions merged cleanly without double-counting.
              </Text>
            ) : null}
          </View>

          {/* Active Timer Banner */}
          {activeCtx ? (
            <Pressable
              onPress={() => router.push('/timer')}
              accessibilityRole="button"
              accessibilityLabel={`Open active timer for ${activeCtx.activity.title}`}
              style={[
                styles.timerCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: abandonedWarning ? colors.warning : colors.primaryOlive,
                },
              ]}
            >
              {abandonedWarning ? (
                <View style={styles.abandonedBanner}>
                  <AlertTriangle size={15} color={colors.warning} />
                  <Text style={[TYPOGRAPHY.label, { color: colors.warning, flex: 1 }]}>
                    Running for over 12 hours — tap to review or adjust end time
                  </Text>
                </View>
              ) : null}

              <View style={styles.timerRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[TYPOGRAPHY.label, { color: colors.primaryOlive }]}>
                    {activeCtx.session.status === 'running' ? 'TIMING NOW' : 'TIMER PAUSED'}
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.h3, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    {activeCtx.activity.title}
                  </Text>
                  {activeCtx.project ? (
                    <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                      {activeCtx.project.name}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.timerRight}>
                  <TimerDisplay
                    seconds={activeElapsed}
                    status={activeCtx.session.status === 'running' ? 'running' : 'paused'}
                    size="compact"
                  />
                  <IconButton
                    accessibilityLabel={
                      activeCtx.session.status === 'running' ? 'Pause timer' : 'Resume timer'
                    }
                    variant="surface"
                    icon={
                      activeCtx.session.status === 'running' ? (
                        <Pause size={18} color={colors.foreground} />
                      ) : (
                        <Play size={18} color={colors.primaryOlive} />
                      )
                    }
                    onPress={handleToggleTimer}
                  />
                </View>
              </View>
            </Pressable>
          ) : null}

          {/* Daily Reflection Shortcut */}
          <Pressable
            onPress={() => router.push(`/reflection/${todayStr}`)}
            accessibilityRole="button"
            accessibilityLabel="Open daily reflection"
            style={({ pressed }) => [
              styles.reflectionRow,
              {
                backgroundColor: colors.secondarySurface,
                borderColor: colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <BookHeart size={20} color={colors.clayAccent} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                Daily Reflection
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]} numberOfLines={1}>
                {hasReflection
                  ? reflection?.went_well || reflection?.needs_attention || reflection?.general_note
                  : 'Note what went well and what needs attention tomorrow'}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.muted} />
          </Pressable>

          {/* Today's Activity Timeline */}
          <View style={{ gap: SPACING.xs }}>
            <SectionHeading
              title="Today’s Timeline"
              rightSlot={
                <SecondaryButton
                  label="Quick capture"
                  onPress={() => openCaptureSheet('quick_note')}
                  style={{ minHeight: 36, paddingHorizontal: 14, paddingVertical: 6 }}
                />
              }
            />

            {activitiesQuery.isLoading ? (
              <LoadingSkeleton lines={3} />
            ) : activitiesQuery.isError ? (
              <ErrorState
                message="Could not load today's work log."
                onRetry={() => activitiesQuery.refetch()}
              />
            ) : todayActivities.length === 0 ? (
              <EmptyState
                illustration="empty-journal"
                title="Nothing logged today yet"
                description="Capture a quick note, start a timer, or log past work in seconds."
                actionLabel="Capture a moment"
                onAction={() => openCaptureSheet('quick_note')}
              />
            ) : (
              <View>
                {todayActivities.map((act, idx) => (
                  <ActivityRow
                    key={act.id}
                    activity={act}
                    showDivider={idx < todayActivities.length - 1}
                    onPress={() => router.push(`/activity/${act.id}`)}
                  />
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bgDecor: {
    position: 'absolute',
    top: 20,
    right: -40,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    gap: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  greetingBlock: {
    gap: 4,
  },
  summaryCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  timerCard: {
    borderRadius: RADII.surface,
    borderWidth: 1.5,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  abandonedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  timerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  reflectionRow: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
});
