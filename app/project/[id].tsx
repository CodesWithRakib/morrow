import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Archive, ArchiveRestore, BarChart2, Clock, Edit3, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { IconButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { ActivityRow } from '@/design-system/components/Lists';
import { SectionHeading, StatDisplay } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { formatDurationCompact } from '@/shared/utils/dates';

export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const projectQuery = useQuery({
    queryKey: ['projects', 'detail', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () => projectRepository.getById(user!.id, id!),
  });

  const activitiesQuery = useQuery({
    queryKey: ['activities', 'byProject', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () =>
      activityRepository.listTimeline(user!.id, {
        projectId: id,
        limit: 15,
      }),
  });

  const project = projectQuery.data;

  const handleToggleArchive = async () => {
    if (!user || !project) return;
    try {
      const wasActive = project.status === 'active';
      if (wasActive) {
        await projectRepository.archive(user.id, project.id);
        showToast({
          message: 'Project archived. History preserved.',
          tone: 'default',
          actionLabel: 'Undo',
          onAction: async () => {
            await projectRepository.restore(user.id, project.id);
            void queryClient.invalidateQueries({ queryKey: ['projects'] });
            void queryClient.invalidateQueries({ queryKey: ['reports'] });
            void triggerSync();
          },
        });
      } else {
        await projectRepository.restore(user.id, project.id);
        showToast({ message: 'Project restored to active.', tone: 'success' });
      }
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void triggerSync();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to update project status.',
        tone: 'danger',
      });
    }
  };

  const handleDeleteEmpty = async () => {
    if (!user || !project) return;
    setConfirmDeleteOpen(false);
    try {
      await projectRepository.deleteIfEmpty(user.id, project.id);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void triggerSync();
      showToast({ message: 'Empty project deleted.', tone: 'default' });
      router.back();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to delete project.',
        tone: 'warning',
      });
    }
  };

  return (
    <ScreenContainer>
      <ScreenHeader
        rightSlot={
          project ? (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <IconButton
                accessibilityLabel={
                  project.status === 'active' ? 'Archive project' : 'Restore project'
                }
                icon={
                  project.status === 'active' ? (
                    <Archive size={19} color={colors.foreground} />
                  ) : (
                    <ArchiveRestore size={19} color={colors.primaryOlive} />
                  )
                }
                onPress={handleToggleArchive}
              />
              <IconButton
                accessibilityLabel="Edit project"
                icon={<Edit3 size={19} color={colors.foreground} />}
                onPress={() =>
                  router.push({ pathname: '/project/form', params: { id: project.id } })
                }
              />
            </View>
          ) : null
        }
      />

      {projectQuery.isLoading ? (
        <LoadingSkeleton lines={4} />
      ) : projectQuery.isError ? (
        <ErrorState message="Could not load project." onRetry={() => projectQuery.refetch()} />
      ) : !project ? (
        <EmptyState
          illustration="projects"
          title="Project not found"
          description="It may have been removed."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <View style={styles.content}>
          <View style={styles.titleBlock}>
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.colorDot,
                  { backgroundColor: resolveProjectColor(project.color, isDark) },
                ]}
              />
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                {project.project_type.toUpperCase()} · {project.status.toUpperCase()}
              </Text>
            </View>
            <Text accessibilityRole="header" style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>
              {project.name}
            </Text>
            {project.description ? (
              <Text style={[TYPOGRAPHY.bodyLarge, { color: colors.muted }]}>
                {project.description}
              </Text>
            ) : null}
          </View>

          <View
            style={[
              styles.statsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <StatDisplay
              label="Total tracked"
              value={formatDurationCompact(project.total_duration_seconds)}
            />
            <StatDisplay
              label="Activities"
              value={String(project.activity_count)}
            />
          </View>

          <View style={styles.ctaPair}>
            <SecondaryButton
              label="Log time"
              leftIcon={<Clock size={16} color={colors.foreground} />}
              onPress={() =>
                router.push({
                  pathname: '/activity/manual',
                  params: { prefillProjectId: project.id },
                })
              }
              style={{ flex: 1 }}
            />
            <SecondaryButton
              label="Report"
              leftIcon={<BarChart2 size={16} color={colors.primaryOlive} />}
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/reports',
                  params: { projectId: project.id },
                })
              }
              style={{ flex: 1 }}
            />
          </View>

          <View style={{ gap: SPACING.xs }}>
            <SectionHeading
              title="Recent Activities"
              rightSlot={
                project.activity_count > 15 ? (
                  <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>
                    Latest 15 of {project.activity_count}
                  </Text>
                ) : undefined
              }
            />
            {activitiesQuery.isLoading ? (
              <LoadingSkeleton lines={3} />
            ) : activitiesQuery.isError ? (
              <ErrorState
                message="Could not load project activities."
                onRetry={() => activitiesQuery.refetch()}
              />
            ) : (activitiesQuery.data ?? []).length === 0 ? (
              <EmptyState
                illustration="empty-journal"
                title="No activity logged here yet"
                description="Assign activities to this project from Capture or Manual Entry."
                actionLabel="Log first activity"
                onAction={() =>
                  router.push({
                    pathname: '/activity/manual',
                    params: { prefillProjectId: project.id },
                  })
                }
              />
            ) : (
              (activitiesQuery.data ?? []).map((act, idx, arr) => (
                <ActivityRow
                  key={act.id}
                  activity={act}
                  showDivider={idx < arr.length - 1}
                  onPress={() => router.push(`/activity/${act.id}`)}
                />
              ))
            )}
          </View>

          {project.activity_count === 0 ? (
            <SecondaryButton
              label="Delete empty project"
              leftIcon={<Trash2 size={16} color={colors.danger} />}
              onPress={() => setConfirmDeleteOpen(true)}
            />
          ) : null}
        </View>
      )}

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Delete empty project?"
        message="This project has no recorded activities and will be removed."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteEmpty}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.lg,
  },
  titleBlock: {
    gap: SPACING.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statsCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    flexDirection: 'row',
    gap: SPACING.md,
  },
  ctaPair: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
