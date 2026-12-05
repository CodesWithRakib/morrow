import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterChip, PrimaryButton } from '@/design-system/components/Buttons';
import { TextArea, TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { BrandIllustration } from '@/design-system/illustrations/BrandIllustration';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { PROJECT_COLORS, resolveProjectColor } from '@/design-system/tokens/colors';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ProjectColorKey, ProjectType } from '@/domain/entities';
import { PROJECT_COLOR_KEYS, projectSchema } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';

const TYPE_OPTIONS: { value: ProjectType; label: string }[] = [
  { value: 'client', label: 'Client' },
  { value: 'product', label: 'Product' },
  { value: 'internal', label: 'Internal' },
  { value: 'learning', label: 'Learning' },
];

export default function FirstProjectScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const [submitting, setSubmitting] = useState(false);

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

  const finishOnboarding = async () => {
    if (!user) return;
    try {
      await profileRepository.updateProfile(user.id, { onboarding_completed: true });
      await queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
      triggerSync();
      router.replace('/(tabs)/today');
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to finish setup.',
        tone: 'danger',
      });
    }
  };

  const handleCreate = form.handleSubmit(async (values) => {
    if (!user) return;
    setSubmitting(true);
    try {
      await projectRepository.create(user.id, {
        name: values.name,
        description: values.description,
        projectType: values.projectType,
        color: values.color,
      });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await finishOnboarding();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to create project.',
        tone: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader
        showBack={false}
        rightSlot={
          <Pressable
            onPress={finishOnboarding}
            accessibilityRole="button"
            accessibilityLabel="Skip for now"
            style={styles.skipBtn}
          >
            <Text style={[TYPOGRAPHY.body, { color: colors.muted, fontWeight: '600' }]}>
              Skip for now
            </Text>
          </Pressable>
        }
      />

      <View style={styles.content}>
        <View style={styles.artWrap}>
          <BrandIllustration name="projects" width={200} height={125} />
        </View>

        <Text style={[TYPOGRAPHY.micro, { color: colors.muted, letterSpacing: 0.6 }]}>
          STEP 2 OF 2 · WORKSPACE
        </Text>
        <EditorialTitle
          title="Start with a project"
          subtitle="Group related work together, or skip and log activities directly."
        />

        <Controller
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <TextField
              label="Project name"
              placeholder="e.g., Client API Redesign"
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
              placeholder="Short context on what this project covers"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
              minHeight={84}
            />
          )}
        />

        <Controller
          control={form.control}
          name="projectType"
          render={({ field }) => (
            <View style={{ gap: SPACING.sm }}>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Project type</Text>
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
            <View style={{ gap: SPACING.sm }}>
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

        <PrimaryButton
          label="Create Project"
          loading={submitting}
          onPress={handleCreate}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  skipBtn: {
    minHeight: 48,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
  },
  content: {
    gap: SPACING.lg,
    paddingTop: SPACING.xs,
  },
  artWrap: {
    alignItems: 'center',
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
