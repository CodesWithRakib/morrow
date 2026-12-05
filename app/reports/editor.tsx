import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Copy, RotateCcw, Save, Share2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { BackHandler, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { IconButton, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { ConfirmDialog, ErrorState } from '@/design-system/components/Feedback';
import { TextArea, TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ReportType } from '@/domain/entities';
import { reportEditorSchema } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { savedReportRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { toLocalDateString } from '@/shared/utils/dates';

export default function ReportEditorScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    reportType?: ReportType;
    title?: string;
    startDate?: string;
    endDate?: string;
    projectId?: string;
    generatedContent?: string;
  }>();

  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const baseline = params.generatedContent ?? '';
  const startDate = params.startDate ?? toLocalDateString();
  const endDate = params.endDate ?? toLocalDateString();
  const reportType: ReportType = params.reportType ?? 'daily';

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [savedSuccessfully, setSavedSuccessfully] = useState(false);

  const form = useForm({
    resolver: zodResolver(reportEditorSchema),
    defaultValues: {
      title: params.title ?? 'Work Report',
      editedContent: baseline,
    },
  });

  const currentContent = useWatch({ control: form.control, name: 'editedContent' });
  const isModifiedFromBaseline = currentContent !== baseline;
  const { isDirty } = form.formState;

  const requestLeave = useCallback(() => {
    if (isDirty && !savedSuccessfully) {
      setDiscardOpen(true);
      return true;
    }
    router.back();
    return true;
  }, [isDirty, savedSuccessfully, router]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isDirty && !savedSuccessfully) {
        setDiscardOpen(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isDirty, savedSuccessfully]);

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(`${form.getValues('title')}\n\n${form.getValues('editedContent')}`);
      showToast({ message: 'Report copied to clipboard.', tone: 'success' });
    } catch {
      showToast({ message: 'Unable to copy report.', tone: 'danger' });
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({
        title: form.getValues('title'),
        message: `${form.getValues('title')}\n\n${form.getValues('editedContent')}`,
      });
    } catch {
      showToast({ message: 'Unable to open Android share dialog.', tone: 'danger' });
    }
  };

  const handleSave = form.handleSubmit(async (values) => {
    if (!user) return;
    setSaving(true);
    setSaveError(null);
    try {
      await savedReportRepository.save(user.id, {
        id: params.id || undefined,
        reportType,
        title: values.title,
        startDate,
        endDate,
        projectId: params.projectId || null,
        generatedContent: baseline || values.editedContent,
        editedContent: values.editedContent,
      });
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setSavedSuccessfully(true);
      void queryClient.invalidateQueries({ queryKey: ['savedReports'] });
      void triggerSync();
      showToast({ message: 'Report saved to your archive.', tone: 'success' });
      router.back();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Unable to save report.');
    } finally {
      setSaving(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader
        title="Report Editor"
        onBack={requestLeave}
        rightSlot={
          isModifiedFromBaseline && baseline ? (
            <IconButton
              accessibilityLabel="Reset to generated baseline"
              icon={<RotateCcw size={18} color={colors.foreground} />}
              onPress={() => setResetConfirmOpen(true)}
            />
          ) : null
        }
      />

      <View style={styles.content}>
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
          Range: {startDate} to {endDate} · Grounded in recorded activities
        </Text>

        {saveError ? <ErrorState message={saveError} /> : null}

        <Controller
          control={form.control}
          name="title"
          render={({ field, fieldState }) => (
            <TextField
              label="Report title"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />

        <Controller
          control={form.control}
          name="editedContent"
          render={({ field, fieldState }) => (
            <TextArea
              label="Report content"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldState.error?.message}
              minHeight={280}
            />
          )}
        />

        <View style={styles.actionRow}>
          <SecondaryButton
            label="Copy"
            leftIcon={<Copy size={16} color={colors.foreground} />}
            onPress={handleCopy}
            style={{ flex: 1 }}
          />
          <SecondaryButton
            label="Share"
            leftIcon={<Share2 size={16} color={colors.foreground} />}
            onPress={handleShare}
            style={{ flex: 1 }}
          />
        </View>

        <PrimaryButton
          label="Save Report"
          leftIcon={<Save size={16} color={colors.primaryOliveForeground} />}
          loading={saving}
          onPress={handleSave}
        />
      </View>

      <ConfirmDialog
        visible={resetConfirmOpen}
        title="Reset to generated baseline?"
        message="This will replace your manual edits in the editor with the original generated report."
        confirmLabel="Reset"
        destructive
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          setResetConfirmOpen(false);
          form.setValue('editedContent', baseline, { shouldDirty: true });
          showToast({ message: 'Restored original generated report.', tone: 'default' });
        }}
      />

      <ConfirmDialog
        visible={discardOpen}
        title="Discard unsaved report edits?"
        message="You have unsaved changes in this report."
        confirmLabel="Discard"
        destructive
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          setDiscardOpen(false);
          router.back();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.base },
  actionRow: { flexDirection: 'row', gap: SPACING.md },
});
