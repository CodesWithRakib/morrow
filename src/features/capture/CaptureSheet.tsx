import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Clock, FilePlus2, Play, StickyNote } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterChip, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { TextField } from '@/design-system/components/Inputs';
import { BottomSheet } from '@/design-system/components/Layout';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { quickNoteSchema, startTimerSchema } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore, type CaptureMode } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { timerRepository } from '@/infrastructure/sqlite/repositories/timerRepository';

export function CaptureSheet() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();

  const open = useUiStore((s) => s.captureSheetOpen);
  const close = useUiStore((s) => s.closeCaptureSheet);
  const mode = useUiStore((s) => s.captureDraft.mode);
  const title = useUiStore((s) => s.captureDraft.title);
  const projectId = useUiStore((s) => s.captureDraft.projectId);
  const status = useUiStore((s) => s.captureDraft.status);
  const updateDraft = useUiStore((s) => s.updateCaptureDraft);
  const resetDraft = useUiStore((s) => s.resetCaptureDraft);
  const showToast = useUiStore((s) => s.showToast);

  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, 'active'],
    enabled: Boolean(user?.id) && open,
    queryFn: () => projectRepository.listWithStats(user!.id, 'active'),
  });

  const activeTimerQuery = useQuery({
    queryKey: ['activeTimer', user?.id],
    enabled: Boolean(user?.id) && open,
    queryFn: () => timerRepository.getActiveTimer(user!.id),
  });

  const handleSaveQuickNote = async () => {
    if (!user) return;
    const parsed = quickNoteSchema.safeParse({
      title,
      projectId,
      status,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a title.');
      return;
    }

    setSubmitting(true);
    setError(undefined);
    try {
      await activityRepository.createQuickNote(user.id, {
        title: parsed.data.title,
        projectId: parsed.data.projectId ?? null,
        status: parsed.data.status,
      });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      resetDraft();
      close();
      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['today'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      showToast({ message: 'Work moment remembered.', tone: 'success' });
      triggerSync();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save activity.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartTimer = async () => {
    if (!user) return;
    const parsed = startTimerSchema.safeParse({
      title,
      projectId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter an activity title.');
      return;
    }

    setSubmitting(true);
    setError(undefined);
    try {
      await timerRepository.startNewTimer(user.id, {
        title: parsed.data.title,
        projectId: parsed.data.projectId ?? null,
      });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      resetDraft();
      close();
      queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['today'] });
      showToast({ message: 'Timer started.', tone: 'success' });
      triggerSync();
      router.push('/timer');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start timer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenManual = () => {
    close();
    router.push({
      pathname: '/activity/manual',
      params: {
        prefillTitle: title,
        prefillProjectId: projectId ?? '',
      },
    });
  };

  const modes: { key: CaptureMode; label: string; icon: React.ReactNode }[] = [
    {
      key: 'quick_note',
      label: 'Quick Note',
      icon: (
        <StickyNote
          size={15}
          color={mode === 'quick_note' ? colors.primaryOliveForeground : colors.foreground}
        />
      ),
    },
    {
      key: 'start_timer',
      label: 'Start Timer',
      icon: (
        <Play
          size={15}
          color={mode === 'start_timer' ? colors.primaryOliveForeground : colors.foreground}
        />
      ),
    },
    {
      key: 'manual',
      label: 'Manual Log',
      icon: (
        <Clock
          size={15}
          color={mode === 'manual' ? colors.primaryOliveForeground : colors.foreground}
        />
      ),
    },
  ];

  const activeTimer = activeTimerQuery.data;

  return (
    <BottomSheet
      visible={open}
      onClose={close}
      title="Capture a moment."
      dismissDisabled={submitting}
    >
      <View style={styles.content}>
        {/* Mode Switcher */}
        <View style={[styles.modeBar, { backgroundColor: colors.secondarySurface }]}>
          {modes.map((m) => {
            const selected = mode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => {
                  setError(undefined);
                  updateDraft({ mode: m.key });
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={[
                  styles.modePill,
                  selected && { backgroundColor: colors.primaryOlive },
                ]}
              >
                {m.icon}
                <Text
                  style={[
                    TYPOGRAPHY.label,
                    {
                      color: selected ? colors.primaryOliveForeground : colors.foreground,
                      fontWeight: '600',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'manual' ? (
          <View style={styles.manualCard}>
            <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
              Log completed work with exact start/end times or duration, including past dates and overlap checking.
            </Text>
            <PrimaryButton
              label="Open detailed time entry"
              leftIcon={<FilePlus2 size={18} color={colors.primaryOliveForeground} />}
              onPress={handleOpenManual}
            />
          </View>
        ) : (
          <>
            {mode === 'start_timer' && activeTimer ? (
              <View
                style={[
                  styles.activeAlert,
                  { backgroundColor: colors.secondarySurface, borderColor: colors.warning },
                ]}
              >
                <Text style={[TYPOGRAPHY.label, { color: colors.foreground, fontWeight: '600' }]}>
                  Timer already running: {activeTimer.activity.title}
                </Text>
                <SecondaryButton
                  label="View active timer"
                  onPress={() => {
                    close();
                    router.push('/timer');
                  }}
                />
              </View>
            ) : null}

            <TextField
              label={mode === 'start_timer' ? 'What are you starting?' : 'What did you work on?'}
              placeholder={
                mode === 'start_timer'
                  ? 'e.g., Debug webhook signature check'
                  : 'e.g., Reviewed onboarding PR and updated specs'
              }
              value={title}
              onChangeText={(text) => {
                setError(undefined);
                updateDraft({ title: text });
              }}
              error={error}
              autoFocus={open}
              returnKeyType="done"
              onSubmitEditing={
                mode === 'start_timer'
                  ? activeTimer
                    ? undefined
                    : handleStartTimer
                  : handleSaveQuickNote
              }
            />

            {/* Optional Project Chips */}
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Project (optional)</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                <FilterChip
                  label="No project"
                  selected={projectId === null}
                  onPress={() => updateDraft({ projectId: null })}
                />
                {(projectsQuery.data ?? []).map((p) => (
                  <FilterChip
                    key={p.id}
                    label={p.name}
                    selected={projectId === p.id}
                    dotColor={resolveProjectColor(p.color, isDark)}
                    onPress={() => updateDraft({ projectId: p.id })}
                  />
                ))}
              </ScrollView>
            </View>

            {mode === 'quick_note' ? (
              <View style={styles.statusRow}>
                <FilterChip
                  label="Completed"
                  selected={status === 'completed'}
                  onPress={() => updateDraft({ status: 'completed' })}
                />
                <FilterChip
                  label="In progress"
                  selected={status === 'in_progress'}
                  onPress={() => updateDraft({ status: 'in_progress' })}
                />
              </View>
            ) : null}

            <PrimaryButton
              label={mode === 'start_timer' ? 'Start timer' : 'Save moment'}
              loading={submitting}
              disabled={mode === 'start_timer' && Boolean(activeTimer)}
              onPress={mode === 'start_timer' ? handleStartTimer : handleSaveQuickNote}
            />
          </>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.base,
    paddingBottom: SPACING.sm,
  },
  modeBar: {
    flexDirection: 'row',
    borderRadius: RADII.pill,
    padding: 4,
    gap: 4,
  },
  modePill: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm,
  },
  chipRow: {
    gap: SPACING.sm,
    paddingVertical: 2,
  },
  statusRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  manualCard: {
    gap: SPACING.base,
    paddingVertical: SPACING.sm,
  },
  activeAlert: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
});
