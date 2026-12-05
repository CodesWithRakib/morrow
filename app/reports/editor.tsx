import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Copy, RotateCcw, Save, Share2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Share, StyleSheet, Text, View } from 'react-native';
import { IconButton, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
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

  const form = useForm({
    resolver: zodResolver(reportEditorSchema),
    defaultValues: {
      title: params.title ?? 'Work Report',
      editedContent: baseline,
    },
  });

  const currentContent = useWatch({ control: form.control, name: 'editedContent' });
  const isModifiedFromBaseline = currentContent !== baseline;

  const handleCopy = async () => {
    await Clipboard.setStringAsync(`${form.getValues('title')}\n\n${form.getValues('editedContent')}`);
    showToast({ message: 'Report copied to clipboard.', tone: 'success' });
  };

  const handleShare = async () => {
    await Share.share({
      title: form.getValues('title'),
      message: `${form.getValues('title')}\n\n${form.getValues('editedContent')}`,
    });
  };

  const handleSave = form.handleSubmit(async (values) => {
    if (!user) return;
    setSaving(true);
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
      queryClient.invalidateQueries({ queryKey: ['savedReports'] });
      triggerSync();
      showToast({ message: 'Report saved to your archive.', tone: 'success' });
      router.back();
    } finally {
      setSaving(false);
    }
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader
        title="Report Editor"
        rightSlot={
          isModifiedFromBaseline && baseline ? (
            <IconButton
              accessibilityLabel="Reset to generated baseline"
              icon={<RotateCcw size={18} color={colors.foreground} />}
              onPress={() => {
                form.setValue('editedContent', baseline);
                showToast({ message: 'Restored original generated report.', tone: 'default' });
              }}
            />
          ) : null
        }
      />

      <View style={styles.content}>
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
          Range: {startDate} to {endDate} · Grounded in recorded activities
        </Text>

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
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.base },
  actionRow: { flexDirection: 'row', gap: SPACING.md },
});
