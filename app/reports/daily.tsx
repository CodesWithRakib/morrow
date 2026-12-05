import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  FilterChip,
  IconButton,
  PrimaryButton,
} from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { ReportSection } from '@/design-system/components/Lists';
import { DurationText, StatDisplay } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { buildDailyReport } from '@/domain/services/reportGenerator';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { dailyNoteRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import {
  addDays,
  formatDurationCompact,
  formatFullDate,
  toLocalDateString,
} from '@/shared/utils/dates';

export default function DailyReportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const todayStr = toLocalDateString();
  const [date, setDate] = useState(todayStr);

  const sourceQuery = useQuery({
    queryKey: ['reports', 'daily', user?.id, date],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const [{ activities, sessions }, projects, dailyNote] = await Promise.all([
        activityRepository.listRangeRaw(user!.id, date, date),
        projectRepository.listAll(user!.id),
        dailyNoteRepository.getByDate(user!.id, date),
      ]);
      return {
        activities,
        sessions,
        projects,
        dailyNotes: dailyNote ? [dailyNote] : [],
      };
    },
  });

  const report = useMemo(() => {
    if (!sourceQuery.data) return null;
    return buildDailyReport(date, sourceQuery.data);
  }, [date, sourceQuery.data]);

  const isFutureBlocked = date >= todayStr;

  return (
    <ScreenContainer>
      <ScreenHeader
        title="Daily Report"
        rightSlot={
          date !== todayStr ? (
            <FilterChip label="Today" selected={false} onPress={() => setDate(todayStr)} />
          ) : null
        }
      />

      <View style={styles.content}>
        <View style={styles.navRow}>
          <IconButton
            accessibilityLabel="Previous day"
            variant="surface"
            icon={<ChevronLeft size={20} color={colors.foreground} />}
            onPress={() => setDate((d) => addDays(d, -1))}
          />
          <Text style={[TYPOGRAPHY.h3, { color: colors.foreground, flex: 1, textAlign: 'center' }]}>
            {formatFullDate(date)}
          </Text>
          <IconButton
            accessibilityLabel="Next day"
            variant="surface"
            disabled={isFutureBlocked}
            icon={<ChevronRight size={20} color={colors.foreground} />}
            onPress={() => setDate((d) => addDays(d, 1))}
          />
        </View>

        {sourceQuery.isLoading ? (
          <LoadingSkeleton lines={4} />
        ) : sourceQuery.isError ? (
          <ErrorState
            message="Could not generate this daily report."
            onRetry={() => sourceQuery.refetch()}
          />
        ) : !report || (report.activityCount === 0 && !report.reflection) ? (
          <EmptyState
            illustration="empty-reports"
            title="Nothing recorded on this date"
            description="Daily reports only include actual recorded work and reflections."
            actionLabel="Log work for this date"
            onAction={() =>
              router.push({ pathname: '/activity/manual', params: { prefillDate: date } })
            }
          />
        ) : (
          <>
            <ReportSection title="Summary">
              <View style={styles.kpiRow}>
                <StatDisplay
                  label="Total tracked"
                  value={formatDurationCompact(report.totalSeconds)}
                />
                <StatDisplay
                  label="Completed"
                  value={String(report.completedActivities.length)}
                />
                <StatDisplay
                  label="In progress"
                  value={String(report.inProgressActivities.length)}
                />
              </View>
            </ReportSection>

            {report.projectBreakdown.length > 0 ? (
              <ReportSection title="By Project">
                {report.projectBreakdown.map((p) => (
                  <View key={p.projectId ?? 'none'} style={styles.lineRow}>
                    <Text style={[TYPOGRAPHY.body, { color: colors.foreground, flex: 1 }]}>
                      {p.projectName}
                    </Text>
                    <DurationText seconds={p.durationSeconds} variant="label" />
                  </View>
                ))}
              </ReportSection>
            ) : null}

            {report.completedActivities.length > 0 ? (
              <ReportSection title="Completed Work">
                {report.completedActivities.map((item) => (
                  <View key={item.id} style={styles.lineRow}>
                    <Text style={[TYPOGRAPHY.body, { color: colors.foreground, flex: 1 }]}>
                      • {item.title}
                      {item.projectName ? ` (${item.projectName})` : ''}
                    </Text>
                    {item.durationSeconds > 0 ? (
                      <DurationText seconds={item.durationSeconds} variant="label" />
                    ) : null}
                  </View>
                ))}
              </ReportSection>
            ) : null}

            {report.inProgressActivities.length > 0 ? (
              <ReportSection title="Pending / In Progress">
                {report.inProgressActivities.map((item) => (
                  <Text key={item.id} style={[TYPOGRAPHY.body, { color: colors.muted }]}>
                    • {item.title}
                    {item.projectName ? ` (${item.projectName})` : ''}
                  </Text>
                ))}
              </ReportSection>
            ) : null}

            {report.reflection ? (
              <ReportSection title="Daily Reflection">
                {report.reflection.went_well ? (
                  <Text style={[TYPOGRAPHY.body, { color: colors.foreground }]}>
                    Went well: {report.reflection.went_well}
                  </Text>
                ) : null}
                {report.reflection.needs_attention ? (
                  <Text style={[TYPOGRAPHY.body, { color: colors.foreground }]}>
                    Attention tomorrow: {report.reflection.needs_attention}
                  </Text>
                ) : null}
                {report.reflection.general_note ? (
                  <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
                    {report.reflection.general_note}
                  </Text>
                ) : null}
              </ReportSection>
            ) : null}

            <PrimaryButton
              label="Edit & Share Report"
              onPress={() =>
                router.push({
                  pathname: '/reports/editor',
                  params: {
                    reportType: 'daily',
                    title: `Daily Report — ${formatFullDate(date)}`,
                    startDate: date,
                    endDate: date,
                    generatedContent: report.generatedText,
                  },
                })
              }
            />
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.lg },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  kpiRow: { flexDirection: 'row', gap: SPACING.md },
  lineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
});
