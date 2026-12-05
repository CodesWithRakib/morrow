import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterChip, PrimaryButton } from '@/design-system/components/Buttons';
import { ConfirmDialog, ErrorState, LoadingSkeleton } from '@/design-system/components/Feedback';
import { TextArea, TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { PROJECT_COLORS, resolveProjectColor } from '@/design-system/tokens/colors';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ProjectColorKey, ProjectType } from '@/domain/entities';
import { PROJECT_COLOR_KEYS, projectSchema } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';

const TYPE_OPTIONS: { value: ProjectType; label: string }[] = [
  { value: 'client', label: 'Client' },
  { value: 'product', label: 'Product' },
  { value: 'internal', label: 'Internal' },
  { value: 'learning', label: 'Learning' },
];

export default function ProjectFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);
  const [savedSuccessfully, setSavedSuccessfully] = useState(false);

  const existingQuery = useQuery({
    queryKey: ['projects', 'detail', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () => projectRepository.getById(user!.id, id!),
  });

  const form = useForm({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: '',
      description: '',
      projectType: 'client' as const,
      color: 'olive' as const,
      status: 'active' as const,
    },
  });

  useEffect(() => {
    const p = existingQuery.data;
    if (p) {
      form.reset({
        name: p.name,
        description: p.description,
        projectType: p.project_type,
        color: p.color,
        status: p.status,
      });
    }
  }, [existingQuery.data, form]);

  const { isDirty } = form.formState;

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
    if (!user) return;
    setSubmitting(true);
    setServerError(null);
    try {
      if (isEditing && id) {
        await projectRepository.update(user.id, id, {
          name: values.name,
          description: values.description,
          projectType: values.projectType,
          color: values.color,
          status: values.status,
        });
        showToast({ message: 'Project updated.', tone: 'success' });
      } else {
        await projectRepository.create(user.id, {
          name: values.name,
          description: values.description,
          projectType: values.projectType,
          color: values.color,
        });
        showToast({ message: 'Project created.', tone: 'success' });
      }
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setSavedSuccessfully(true);
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void triggerSync();
      router.back();
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Unable to save project.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title={isEditing ? 'Edit Project' : 'New Project'} onBack={requestLeave} />

      {isEditing && existingQuery.isLoading ? (
        <LoadingSkeleton lines={4} />
      ) : isEditing && (existingQuery.isError || !existingQuery.data) ? (
        <ErrorState
          message="Could not load project details."
          onRetry={() => existingQuery.refetch()}
        />
      ) : (
        <View style={styles.content}>
          <EditorialTitle
            title={isEditing ? 'Update project' : 'Create a project'}
            subtitle="Projects with recorded work are archived rather than deleted to preserve your timeline."
          />

          {serverError ? <ErrorState message={serverError} /> : null}

        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <TextField
              label="Project name"
              placeholder="e.g., Morrow Mobile"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />

        <Controller
          control={form.control}
          name="description"
          render={({ field, fieldState }) => (
            <TextArea
              label="Description (optional)"
              placeholder="Client, deliverable, or focus context"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
              minHeight={92}
            />
          )}
        />

        <Controller
          control={form.control}
          name="projectType"
          render={({ field }) => (
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Type</Text>
              <View style={styles.chipRow}>
                {TYPE_OPTIONS.map((t) => (
                  <FilterChip
                    key={t.value}
                    label={t.label}
                    selected={field.value === t.value}
                    onPress={() => field.onChange(t.value)}
                  />
                ))}
              </View>
            </View>
          )}
        />

        <Controller
          control={form.control}
          name="color"
          render={({ field }) => (
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Color</Text>
              <View style={styles.colorGrid}>
                {PROJECT_COLOR_KEYS.map((key: ProjectColorKey) => {
                  const hex = resolveProjectColor(key, isDark);
                  const selected = field.value === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => field.onChange(key)}
                      accessibilityRole="radio"
                      accessibilityLabel={PROJECT_COLORS[key].label}
                      accessibilityState={{ selected }}
                      style={[
                        styles.swatch,
                        {
                          backgroundColor: hex,
                          borderColor: selected ? colors.foreground : 'transparent',
                        },
                      ]}
                    >
                      {selected ? <Check size={18} color="#FFFFFF" /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        />

        {isEditing ? (
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <View style={{ gap: SPACING.xs }}>
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Status</Text>
                <View style={styles.chipRow}>
                  <FilterChip
                    label="Active"
                    selected={field.value === 'active'}
                    onPress={() => field.onChange('active')}
                  />
                  <FilterChip
                    label="Archived"
                    selected={field.value === 'archived'}
                    onPress={() => field.onChange('archived')}
                  />
                </View>
              </View>
            )}
          />
        ) : null}

        <PrimaryButton
          label={isEditing ? 'Save project' : 'Create project'}
          loading={submitting}
          onPress={handleSave}
        />
      </View>
      )}

      <ConfirmDialog
        visible={discardVisible}
        title="Discard project changes?"
        message="You have unsaved edits on this project."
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
    gap: SPACING.lg,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  swatch: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
