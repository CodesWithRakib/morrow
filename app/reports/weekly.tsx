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
import { buildPeriodReport } from '@/domain/services/reportGenerator';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { dailyNoteRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { addDays, endOfWeek, formatDurationCompact, startOfWeek, toLocalDateString } from '@/shared/utils/dates';

export default function WeeklyReportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const weekStartsOn = profile?.week_starts_on ?? 1;

  const todayStr = toLocalDateString();
  const currentWeekStart = startOfWeek(todayStr, weekStartsOn);
  const [weekAnchor, setWeekAnchor] = useState(todayStr);
  const startDate = startOfWeek(weekAnchor, weekStartsOn);
  const endDate = endOfWeek(weekAnchor, weekStartsOn);
  const isCurrentOrFutureWeek = startDate >= currentWeekStart;

  const sourceQuery = useQuery({
    queryKey: ['reports', 'source', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const [{ activities, sessions }, projects, dailyNotes] = await Promise.all([
        activityRepository.listAllRaw(user!.id),
        projectRepository.listAll(user!.id),
        dailyNoteRepository.listAll(user!.id),
      ]);
      return { activities, sessions, projects, dailyNotes };
    },
  });

  const report = useMemo(() => {
    if (!sourceQuery.data) return null;
    return buildPeriodReport(startDate, endDate, sourceQuery.data);
  }, [sourceQuery.data, startDate, endDate]);

  const maxDaySeconds = useMemo(() => {
    if (!report) return 1;
    return Math.max(1, ...report.dailyDistribution.map((d) => d.durationSeconds));
  }, [report]);

  return (
    <ScreenContainer>
      <ScreenHeader
        title="Weekly Report"
        rightSlot={
          startDate !== currentWeekStart ? (
            <FilterChip
              label="This week"
              selected={false}
              onPress={() => setWeekAnchor(todayStr)}
            />
          ) : null
        }
      />

      <View style={styles.content}>
        <View style={styles.navRow}>
          <IconButton
            accessibilityLabel="Previous week"
            variant="surface"
            icon={<ChevronLeft size={20} color={colors.foreground} />}
            onPress={() => setWeekAnchor((d) => addDays(d, -7))}
          />
          <Text style={[TYPOGRAPHY.h3, { color: colors.foreground, flex: 1, textAlign: 'center' }]}>
            {startDate} – {endDate}
          </Text>
          <IconButton
            accessibilityLabel="Next week"
            variant="surface"
            disabled={isCurrentOrFutureWeek}
            icon={<ChevronRight size={20} color={colors.foreground} />}
            onPress={() => setWeekAnchor((d) => addDays(d, 7))}
          />
        </View>

        {sourceQuery.isLoading ? (
          <LoadingSkeleton lines={4} />
        ) : sourceQuery.isError ? (
          <ErrorState
            message="Could not generate weekly report."
            onRetry={() => sourceQuery.refetch()}
          />
        ) : !report || (report.activityCount === 0 && report.reflections.length === 0) ? (
          <EmptyState
            illustration="empty-reports"
            title="No recorded activity this week"
            description="Capture work moments or run a timer to generate your weekly report."
            actionLabel="Log work"
            onAction={() => router.push('/activity/manual')}
          />
        ) : (
          <>
            <ReportSection title="Weekly Totals">
              <View style={styles.kpiRow}>
                <StatDisplay
                  label="Total time"
                  value={formatDurationCompact(report.totalSeconds)}
                  hint={
                    report.deltaSeconds === null
                      ? 'No prior week data'
                      : `${report.deltaSeconds >= 0 ? '+' : '-'}${formatDurationCompact(Math.abs(report.deltaSeconds))} vs prior`
                  }
                />
                <StatDisplay label="Active days" value={`${report.activeDays} / 7`} />
                <StatDisplay label="Activities" value={String(report.activityCount)} />
              </View>
            </ReportSection>

            <ReportSection title="Daily Breakdown">
              <View style={styles.barChart}>
                {report.dailyDistribution.map((day) => {
                  const pct = Math.max(4, Math.round((day.durationSeconds / maxDaySeconds) * 100));
                  return (
                    <View
                      key={day.date}
                      accessible
                      accessibilityLabel={`${day.label}: ${formatDurationCompact(day.durationSeconds)}`}
                      style={styles.barCol}
                    >
                      <View style={[styles.barTrack, { backgroundColor: colors.secondarySurface }]}>
                        <View
                          style={{
                            width: '100%',
                            height: day.durationSeconds > 0 ? `${pct}%` : 2,
                            backgroundColor:
                              day.durationSeconds > 0 ? colors.primaryOlive : colors.border,
                            borderRadius: 6,
                          }}
                        />
                      </View>
                      <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>{day.label}</Text>
                    </View>
                  );
                })}
              </View>
            </ReportSection>

            {report.projectBreakdown.length > 0 ? (
              <ReportSection title="Projects">
                {report.projectBreakdown.map((p) => (
                  <View key={p.projectId ?? 'none'} style={styles.lineRow}>
                    <Text style={[TYPOGRAPHY.body, { color: colors.foreground, flex: 1 }]}>
                      {p.projectName} ({p.activityCount})
                    </Text>
                    <DurationText seconds={p.durationSeconds} variant="label" />
                  </View>
                ))}
              </ReportSection>
            ) : null}

            {report.highlights.length > 0 ? (
              <ReportSection title="Work Highlights">
                {report.highlights.slice(0, 12).map((h) => (
                  <View key={h.id} style={styles.lineRow}>
                    <Text style={[TYPOGRAPHY.body, { color: colors.foreground, flex: 1 }]}>
                      • {h.title}
                      {h.projectName ? ` [${h.projectName}]` : ''}
                    </Text>
                    {h.durationSeconds > 0 ? (
                      <DurationText seconds={h.durationSeconds} variant="label" />
                    ) : null}
                  </View>
                ))}
              </ReportSection>
            ) : null}

            <PrimaryButton
              label="Edit & Share Weekly Report"
              onPress={() =>
                router.push({
                  pathname: '/reports/editor',
                  params: {
                    reportType: 'weekly',
                    title: `Weekly Report (${startDate} – ${endDate})`,
                    startDate,
                    endDate,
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
  barChart: { flexDirection: 'row', alignItems: 'flex-end', height: 108, gap: SPACING.sm },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', maxWidth: 26, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  lineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
});
