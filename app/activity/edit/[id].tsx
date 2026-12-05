import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterChip, PrimaryButton } from '@/design-system/components/Buttons';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { TextArea, TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { editActivitySchema, type EditActivityFormValues } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';

export default function EditActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);
  const [savedSuccessfully, setSavedSuccessfully] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['activities', 'detail', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () => activityRepository.getById(user!.id, id!),
  });

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, 'all'],
    enabled: Boolean(user?.id),
    queryFn: () => projectRepository.listAll(user!.id),
  });

  const form = useForm<EditActivityFormValues>({
    resolver: zodResolver(editActivitySchema),
    defaultValues: {
      title: '',
      projectId: null,
      activityDate: '',
      status: 'completed',
      description: '',
      overrideDurationMinutes: null,
    },
  });

  useEffect(() => {
    const act = detailQuery.data;
    if (act) {
      form.reset({
        title: act.title,
        projectId: act.project_id,
        activityDate: act.activity_date,
        status: act.status,
        description: act.description,
        overrideDurationMinutes:
          act.total_duration_seconds > 0
            ? Math.round(act.total_duration_seconds / 60)
            : null,
      });
    }
  }, [detailQuery.data, form]);

  const { isDirty, dirtyFields } = form.formState;

  const requestLeave = useCallback(() => {
    if (isDirty && !savedSuccessfully) {
      setDiscardVisible(true);
      return true;
    }
    router.back();
    return true;
  }, [isDirty, savedSuccessfully, router]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isDirty && !savedSuccessfully) {
        setDiscardVisible(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isDirty, savedSuccessfully]);

  const handleSave = form.handleSubmit(async (values) => {
    const act = detailQuery.data;
    if (!user || !act) return;
    setSubmitting(true);
    setServerError(null);
    try {
      await activityRepository.updateActivity(user.id, act.id, act.version, {
        title: values.title,
        projectId: values.projectId,
        activityDate: values.activityDate,
        status: values.status,
        description: values.description,
        overrideDurationMinutes: dirtyFields.overrideDurationMinutes
          ? values.overrideDurationMinutes
          : undefined,
      });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setSavedSuccessfully(true);
      void queryClient.invalidateQueries({ queryKey: ['activities'] });
      void queryClient.invalidateQueries({ queryKey: ['today'] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void triggerSync();
      showToast({ message: 'Activity updated.', tone: 'success' });
      router.back();
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Unable to save activity.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title="Edit Activity" onBack={requestLeave} />

      {detailQuery.isLoading ? (
        <LoadingSkeleton lines={4} />
      ) : detailQuery.isError ? (
        <ErrorState
          message="Could not load activity details."
          onRetry={() => detailQuery.refetch()}
        />
      ) : !detailQuery.data ? (
        <EmptyState
          illustration="empty-journal"
          title="Activity not found"
          description="It may have been removed or synced out."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <View style={styles.content}>
          <EditorialTitle title="Refine details" />
          {serverError ? <ErrorState message={serverError} /> : null}

          <Controller
            control={form.control}
            name="title"
            render={({ field, fieldState }) => (
              <TextField
                label="Title"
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
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Project</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
                  <FilterChip
                    label="No project"
                    selected={field.value === null}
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
              <TextField
                label="Date (YYYY-MM-DD)"
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />

          <Controller
            control={form.control}
            name="overrideDurationMinutes"
            render={({ field, fieldState }) => (
              <TextField
                label="Duration in minutes (optional)"
                placeholder="e.g., 45"
                keyboardType="number-pad"
                value={field.value !== null && field.value !== undefined ? String(field.value) : ''}
                onChangeText={(txt) => {
                  const digits = txt.replace(/[^0-9]/g, '');
                  if (!digits) {
                    field.onChange(null);
                  } else {
                    field.onChange(Number.parseInt(digits, 10));
                  }
                }}
                error={fieldState.error?.message}
              />
            )}
          />

          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <View style={{ gap: SPACING.xs }}>
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Status</Text>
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
              </View>
            )}
          />

          <Controller
            control={form.control}
            name="description"
            render={({ field, fieldState }) => (
              <TextArea
                label="Description"
                value={field.value}
                onChangeText={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />

          <PrimaryButton label="Save changes" loading={submitting} onPress={handleSave} />
        </View>
      )}

      <ConfirmDialog
        visible={discardVisible}
        title="Discard unsaved changes?"
        message="You have unsaved edits on this activity."
        confirmLabel="Discard"
        destructive
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          router.back();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.base,
  },
  rowGap: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
