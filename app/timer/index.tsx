import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AlertTriangle, Pause, Play, Square, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { TimerDisplay } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import {
  computeSessionElapsed,
  isSessionPotentiallyAbandoned,
} from '@/domain/services/timerEngine';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { useLiveTimerNowMs } from '@/features/timer/ActiveTimerTicker';
import {
  timerRepository,
  type ActiveTimerContext,
} from '@/infrastructure/sqlite/repositories/timerRepository';
import { formatTimeOfDay } from '@/shared/utils/dates';

const ActiveTimerCenterPanel = React.memo(function ActiveTimerCenterPanel({
  ctx,
  onCapTwoHours,
}: {
  ctx: ActiveTimerContext;
  onCapTwoHours: (overrideEndedAtMs: number) => void;
}) {
  const { colors, isDark } = useTheme();
  const timeFormat = useUiStore((s) => s.timeFormatPreference);
  const isRunning = ctx.session.status === 'running';
  const nowMs = useLiveTimerNowMs(isRunning);
  const { elapsedSeconds, clockAnomaly } = computeSessionElapsed(ctx.session, nowMs);
  const abandoned = isSessionPotentiallyAbandoned(ctx.session, nowMs);
  const projectColor = ctx.project
    ? resolveProjectColor(ctx.project.color, isDark)
    : colors.primaryOlive;

  return (
    <View style={styles.centerBlock}>
      {ctx.project ? (
        <View style={[styles.projectBadge, { backgroundColor: colors.secondarySurface }]}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: projectColor }} />
          <Text style={[TYPOGRAPHY.label, { color: colors.foreground }]}>
            {ctx.project.name}
          </Text>
        </View>
      ) : null}

      <Text style={[TYPOGRAPHY.h2, { color: colors.foreground, textAlign: 'center' }]}>
        {ctx.activity.title}
      </Text>

      <TimerDisplay
        seconds={elapsedSeconds}
        status={isRunning ? 'running' : 'paused'}
        size="large"
      />

      <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
        Started at {formatTimeOfDay(ctx.session.started_at, timeFormat)}
        {ctx.session.accumulated_paused_seconds > 0
          ? ` · Paused ${Math.round(ctx.session.accumulated_paused_seconds / 60)}m`
          : ''}
      </Text>

      {clockAnomaly ? (
        <View style={[styles.alertCard, { borderColor: colors.warning, backgroundColor: colors.surface }]}>
          <AlertTriangle size={18} color={colors.warning} />
          <Text style={[TYPOGRAPHY.label, { color: colors.muted, flex: 1 }]}>
            A device clock change was detected. Elapsed time was safely protected.
          </Text>
        </View>
      ) : null}

      {abandoned ? (
        <View style={[styles.alertCard, { borderColor: colors.warning, backgroundColor: colors.surface }]}>
          <AlertTriangle size={18} color={colors.warning} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600' }]}>
              Long-running session detected (12h+)
            </Text>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              Forgot to stop earlier? Cap this session at 2 hours or stop at the current time.
            </Text>
            <SecondaryButton
              label="Cap & Save as 2h"
              onPress={() => {
                const startMs = Date.parse(ctx.session.started_at ?? '') || nowMs;
                onCapTwoHours(startMs + 2 * 3600 * 1000);
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
});

export default function ActiveTimerDetailScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeQuery = useQuery({
    queryKey: ['activeTimer', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => timerRepository.getActiveTimer(user!.id),
  });

  const ctx = activeQuery.data;

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
    void queryClient.invalidateQueries({ queryKey: ['activities'] });
    void queryClient.invalidateQueries({ queryKey: ['today'] });
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
    void queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  };

  const handlePauseOrResume = async () => {
    if (!user || !ctx) return;
    setBusy(true);
    try {
      if (ctx.session.status === 'running') {
        await timerRepository.pause(user.id);
      } else {
        await timerRepository.resume(user.id);
      }
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      invalidateAll();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to update timer.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStopAndSave = async (overrideEndedAtMs?: number) => {
    if (!user || !ctx) return;
    setBusy(true);
    try {
      await timerRepository.stopAndSave(user.id, {
        overrideEndedAtMs,
        markActivityCompleted: true,
      });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      invalidateAll();
      void triggerSync();
      showToast({ message: 'Time session saved.', tone: 'success' });
      router.replace('/(tabs)/today');
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to save time session.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!user) return;
    setDiscardDialogOpen(false);
    setBusy(true);
    try {
      await timerRepository.discard(user.id);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      }
      invalidateAll();
      void triggerSync();
      showToast({ message: 'Timer discarded.', tone: 'default' });
      router.replace('/(tabs)/today');
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to discard timer.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  if (activeQuery.isLoading) {
    return (
      <ScreenContainer>
        <ScreenHeader title="Timer" />
        <LoadingSkeleton lines={4} />
      </ScreenContainer>
    );
  }

  if (activeQuery.isError) {
    return (
      <ScreenContainer>
        <ScreenHeader title="Timer" />
        <ErrorState
          message="Could not load the active timer."
          onRetry={() => activeQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  if (!ctx) {
    return (
      <ScreenContainer>
        <ScreenHeader title="Timer" />
        <EmptyState
          illustration="empty-journal"
          title="No active timer"
          description="Start a timer from the Capture button whenever you begin focused work."
          actionLabel="Back to Today"
          onAction={() => router.replace('/(tabs)/today')}
        />
      </ScreenContainer>
    );
  }

  const isRunning = ctx.session.status === 'running';

  return (
    <ScreenContainer>
      <ScreenHeader
        title="Active Timer"
        rightSlot={
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: colors.secondarySurface,
                borderColor: isRunning ? colors.primaryOlive : colors.info,
              },
            ]}
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: isRunning ? colors.primaryOlive : colors.info,
              }}
            />
            <Text style={[TYPOGRAPHY.label, { color: colors.foreground }]}>
              {isRunning ? 'Running' : 'Paused'}
            </Text>
          </View>
        }
      />

      <View style={styles.root}>
        <ActiveTimerCenterPanel ctx={ctx} onCapTwoHours={(ms) => void handleStopAndSave(ms)} />

        <View style={styles.actions}>
          <View style={styles.primaryPair}>
            <SecondaryButton
              label={isRunning ? 'Pause' : 'Resume'}
              leftIcon={
                isRunning ? (
                  <Pause size={18} color={colors.foreground} />
                ) : (
                  <Play size={18} color={colors.primaryOlive} />
                )
              }
              onPress={handlePauseOrResume}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label="Stop & Save"
              leftIcon={<Square size={16} color={colors.primaryOliveForeground} />}
              onPress={() => handleStopAndSave()}
              loading={busy}
              style={{ flex: 1 }}
            />
          </View>

          <Pressable
            onPress={() => setDiscardDialogOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Discard timer session"
            style={styles.discardBtn}
          >
            <Trash2 size={16} color={colors.danger} />
            <Text style={[TYPOGRAPHY.body, { color: colors.danger, fontWeight: '600' }]}>
              Discard session
            </Text>
          </Pressable>
        </View>
      </View>

      <ConfirmDialog
        visible={discardDialogOpen}
        title="Discard this timer?"
        message="This running time session will be removed and will not count toward today’s total."
        confirmLabel="Discard"
        destructive
        onConfirm={handleDiscard}
        onCancel={() => setDiscardDialogOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  root: {
    flex: 1,
    justifyContent: 'space-between',
    gap: SPACING['2xl'],
    paddingVertical: SPACING.xl,
  },
  centerBlock: {
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.xl,
  },
  projectBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  alertCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    marginTop: SPACING.sm,
  },
  actions: {
    gap: SPACING.md,
  },
  primaryPair: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  discardBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
});
