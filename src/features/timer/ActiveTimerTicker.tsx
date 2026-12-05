import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { Pause, Play } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconButton } from '@/design-system/components/Buttons';
import { TimerDisplay } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { TimeSession } from '@/domain/entities';
import { computeSessionElapsed } from '@/domain/services/timerEngine';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';

function isForegroundAppState(state: string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

/**
 * Self-contained live timestamp hook that ticks once per second ONLY while:
 * 1) the timer is actively running, 2) the screen is focused, and 3) AppState is in foreground.
 */
export function useLiveTimerNowMs(isRunning: boolean): number {
  const [isFocused, setIsFocused] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [appActive, setAppActive] = useState(() => isForegroundAppState(AppState.currentState));

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      setNowMs(Date.now());
      return () => setIsFocused(false);
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const active = isForegroundAppState(next);
      setAppActive(active);
      if (active) {
        setNowMs(Date.now());
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!isRunning || !isFocused || !appActive) return;
    const immediate = setTimeout(() => setNowMs(Date.now()), 0);
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(immediate);
      clearInterval(id);
    };
  }, [isRunning, isFocused, appActive]);

  return nowMs;
}

export const ActiveTimerLiveClock = React.memo(function ActiveTimerLiveClock({
  session,
  size = 'compact',
}: {
  session: TimeSession;
  size?: 'compact' | 'large';
}) {
  const isRunning = session.status === 'running';
  const nowMs = useLiveTimerNowMs(isRunning);
  const { elapsedSeconds } = computeSessionElapsed(session, nowMs);

  return (
    <TimerDisplay
      seconds={elapsedSeconds}
      status={isRunning ? 'running' : 'paused'}
      size={size}
    />
  );
});

/**
 * Persistent compact timer indicator rendered above FloatingDock when a timer is active,
 * keeping running timers visible across Today, Journal, Reports, and Projects tabs.
 */
export function MiniTimerBar() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const activeQuery = useQuery({
    queryKey: ['activeTimer', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => timerRepository.getActiveTimer(user!.id),
  });

  const ctx = activeQuery.data;
  if (!ctx || !user) return null;

  const isRunning = ctx.session.status === 'running';
  const accentColor = ctx.project
    ? resolveProjectColor(ctx.project.color, isDark)
    : colors.primaryOlive;

  const handleToggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (isRunning) {
        await timerRepository.pause(user.id);
        showToast({ message: 'Timer paused.', tone: 'default' });
      } else {
        await timerRepository.resume(user.id);
        showToast({ message: 'Timer resumed.', tone: 'success' });
      }
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
      void triggerSync();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to update timer.',
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container} pointerEvents="box-none">
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.surface,
            borderColor: isRunning ? colors.primaryOlive : colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => router.push('/timer')}
          accessibilityRole="button"
          accessibilityLabel={`Open active timer for ${ctx.activity.title}, ${isRunning ? 'running' : 'paused'}`}
          style={({ pressed }) => [styles.mainTap, { opacity: pressed ? 0.78 : 1 }]}
        >
          <View style={[styles.dot, { backgroundColor: accentColor }]} />
          <View style={styles.textWrap}>
            <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600' }]} numberOfLines={1}>
              {ctx.activity.title}
            </Text>
            <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]} numberOfLines={1}>
              {isRunning ? 'Timing now' : 'Paused'}
              {ctx.project ? ` · ${ctx.project.name}` : ''}
            </Text>
          </View>
          <ActiveTimerLiveClock session={ctx.session} size="compact" />
        </Pressable>

        <IconButton
          accessibilityLabel={isRunning ? 'Pause timer' : 'Resume timer'}
          variant="surface"
          disabled={busy}
          icon={
            isRunning ? (
              <Pause size={16} color={colors.foreground} />
            ) : (
              <Play size={16} color={colors.primaryOlive} />
            )
          }
          onPress={handleToggle}
          style={{ minWidth: 44, minHeight: 44 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SPACING.base,
    marginBottom: SPACING.xs,
  },
  bar: {
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    paddingLeft: SPACING.base,
    paddingRight: SPACING.xs,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  mainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 40,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  textWrap: {
    flex: 1,
    gap: 1,
  },
});
