import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Calendar, ChevronRight, FileText } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterChip, PrimaryButton } from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { ReportSection } from '@/design-system/components/Lists';
import { SectionHeading, StatDisplay } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import { buildPeriodReport } from '@/domain/services/reportGenerator';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  dailyNoteRepository,
  savedReportRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import {
  addDays,
  endOfWeek,
  formatDurationCompact,
  startOfWeek,
  toLocalDateString,
} from '@/shared/utils/dates';

type PeriodOption = 'this_week' | 'last_week' | 'last_30';

export default function ReportsOverviewScreen() {
  const { projectId: initialProjectId } = useLocalSearchParams<{ projectId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { user, profile, triggerSync } = useAuth();
  const weekStartsOn = profile?.week_starts_on ?? 1;

  const [period, setPeriod] = useState<PeriodOption>('this_week');
  const [projectSelection, setProjectSelection] = useState<{
    param: string | undefined;
    projectId: string | null;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const selectedProjectId =
    projectSelection && projectSelection.param === initialProjectId
      ? projectSelection.projectId
      : initialProjectId || null;

  const setSelectedProjectId = (
    updater: string | null | ((cur: string | null) => string | null)
  ) => {
    const next = typeof updater === 'function' ? updater(selectedProjectId) : updater;
    setProjectSelection({ param: initialProjectId, projectId: next });
  };

  const todayStr = toLocalDateString();
  const { startDate, endDate } = useMemo(() => {
    const currentWeekStart = startOfWeek(todayStr, weekStartsOn);
    if (period === 'this_week') {
      return { startDate: currentWeekStart, endDate: endOfWeek(todayStr, weekStartsOn) };
    }
    if (period === 'last_week') {
      const prevStart = addDays(currentWeekStart, -7);
      return { startDate: prevStart, endDate: addDays(prevStart, 6) };
    }
    return { startDate: addDays(todayStr, -29), endDate: todayStr };
  }, [period, todayStr, weekStartsOn]);

  const savedReportsQuery = useQuery({
    queryKey: ['savedReports', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => savedReportRepository.listAll(user!.id),
  });

  const dataQuery = useQuery({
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
    if (!dataQuery.data) return null;
    return buildPeriodReport(startDate, endDate, dataQuery.data, selectedProjectId);
  }, [dataQuery.data, startDate, endDate, selectedProjectId]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await triggerSync();
      await Promise.all([dataQuery.refetch(), savedReportsQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const maxDaySeconds = useMemo(() => {
    if (!report) return 1;
    return Math.max(1, ...report.dailyDistribution.map((d) => d.durationSeconds));
  }, [report]);

  const comparisonLabel = useMemo(() => {
    if (!report || report.previousPeriodSeconds === null || report.deltaSeconds === null) {
      return 'No prior data';
    }
    if (report.deltaSeconds === 0) return 'Same as prior period';
    const prefix = report.deltaSeconds > 0 ? '+' : '-';
    return `${prefix}${formatDurationCompact(Math.abs(report.deltaSeconds))} vs prior`;
  }, [report]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 156 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primaryOlive}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>
            Reports
          </Text>

          {/* Period Selector */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            <FilterChip
              label="This week"
              selected={period === 'this_week'}
              onPress={() => setPeriod('this_week')}
            />
            <FilterChip
              label="Last week"
              selected={period === 'last_week'}
              onPress={() => setPeriod('last_week')}
            />
            <FilterChip
              label="Last 30 days"
              selected={period === 'last_30'}
              onPress={() => setPeriod('last_30')}
            />
          </ScrollView>

          {/* Optional Project Filter */}
          {(dataQuery.data?.projects.length ?? 0) > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <FilterChip
                label="All projects"
                selected={selectedProjectId === null}
                onPress={() => setSelectedProjectId(null)}
              />
              {dataQuery.data!.projects.map((p) => (
                <FilterChip
                  key={p.id}
                  label={p.name}
                  selected={selectedProjectId === p.id}
                  dotColor={resolveProjectColor(p.color, isDark)}
                  onPress={() =>
                    setSelectedProjectId((cur) => (cur === p.id ? null : p.id))
                  }
                />
              ))}
            </ScrollView>
          ) : null}

          {/* Dedicated Daily & Weekly Shortcuts */}
          <View style={styles.shortcutRow}>
            <Pressable
              onPress={() => router.push('/reports/daily')}
              accessibilityRole="button"
              accessibilityLabel="Open Daily Report"
              style={[
                styles.shortcutCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Calendar size={18} color={colors.primaryOlive} />
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600', flex: 1 }]}>
                Daily Report
              </Text>
              <ChevronRight size={16} color={colors.muted} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/reports/weekly')}
              accessibilityRole="button"
              accessibilityLabel="Open Weekly Report"
              style={[
                styles.shortcutCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <FileText size={18} color={colors.clayAccent} />
              <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600', flex: 1 }]}>
                Weekly Report
              </Text>
              <ChevronRight size={16} color={colors.muted} />
            </Pressable>
          </View>

          {dataQuery.isLoading ? (
            <LoadingSkeleton lines={4} />
          ) : dataQuery.isError ? (
            <ErrorState
              message="Could not compute report analytics."
              onRetry={() => dataQuery.refetch()}
            />
          ) : !report || (report.activityCount === 0 && report.totalSeconds === 0) ? (
            <EmptyState
              illustration="empty-reports"
              title="No recorded activity in this window"
              description="Morrow builds reports strictly from recorded work—never fabricated trends."
              actionLabel="Log past work"
              onAction={() => router.push('/activity/manual')}
            />
          ) : (
            <>
              <ReportSection title={`${startDate} — ${endDate}`}>
                <View style={styles.kpiRow}>
                  <StatDisplay
                    label="Tracked time"
                    value={formatDurationCompact(report.totalSeconds)}
                    hint={comparisonLabel}
                  />
                  <StatDisplay
                    label="Activities"
                    value={String(report.activityCount)}
                    hint={`${report.activeDays} active days`}
                  />
                </View>
              </ReportSection>

              {/* Accessible Daily Distribution Chart */}
              {report.dailyDistribution.length <= 14 ? (
                <ReportSection title="Daily Distribution">
                  <View style={styles.barChart}>
                    {report.dailyDistribution.map((bucket) => {
                      const heightPct = Math.max(
                        4,
                        Math.round((bucket.durationSeconds / maxDaySeconds) * 100)
                      );
                      return (
                        <View
                          key={bucket.date}
                          accessible
                          accessibilityLabel={`${bucket.date}: ${formatDurationCompact(bucket.durationSeconds)} across ${bucket.activityCount} activities`}
                          style={styles.barCol}
                        >
                          <View style={[styles.barTrack, { backgroundColor: colors.secondarySurface }]}>
                            <View
                              style={[
                                styles.barFill,
                                {
                                  height: bucket.durationSeconds > 0 ? `${heightPct}%` : 2,
                                  backgroundColor:
                                    bucket.durationSeconds > 0
                                      ? colors.primaryOlive
                                      : colors.border,
                                },
                              ]}
                            />
                          </View>
                          <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]} numberOfLines={1}>
                            {bucket.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </ReportSection>
              ) : null}

              {/* Project Breakdown */}
              <ReportSection title="Project Breakdown">
                <View style={{ gap: SPACING.md }}>
                  {report.projectBreakdown.map((proj) => (
                    <View key={proj.projectId ?? 'unassigned'} style={{ gap: 6 }}>
                      <View style={styles.projHeader}>
                        <View style={styles.projNameRow}>
                          <View
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 4,
                              backgroundColor: resolveProjectColor(proj.color, isDark),
                            }}
                          />
                          <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                            {proj.projectName}
                          </Text>
                        </View>
                        <Text style={[TYPOGRAPHY.label, TABULAR_NUMS_STYLE, { color: colors.foreground }]}>
                          {formatDurationCompact(proj.durationSeconds)} · {proj.sharePercent}%
                        </Text>
                      </View>
                      <View style={[styles.projTrack, { backgroundColor: colors.secondarySurface }]}>
                        <View
                          style={[
                            styles.projFill,
                            {
                              width: `${proj.sharePercent}%`,
                              backgroundColor: resolveProjectColor(proj.color, isDark),
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </ReportSection>

              <PrimaryButton
                label="Generate & Edit Report"
                onPress={() =>
                  router.push({
                    pathname: '/reports/editor',
                    params: {
                      reportType: period === 'last_30' ? 'custom' : 'weekly',
                      title: `Work Report (${startDate} to ${endDate})`,
                      startDate,
                      endDate,
                      projectId: selectedProjectId ?? '',
                      generatedContent: report.generatedText,
                    },
                  })
                }
              />
            </>
          )}

          {/* Saved Reports Archive */}
          {(savedReportsQuery.data?.length ?? 0) > 0 ? (
            <View style={{ gap: SPACING.xs }}>
              <SectionHeading title={`Saved Reports (${savedReportsQuery.data!.length})`} />
              {savedReportsQuery.data!.slice(0, 10).map((saved) => (
                <Pressable
                  key={saved.id}
                  onPress={() =>
                    router.push({
                      pathname: '/reports/editor',
                      params: {
                        id: saved.id,
                        reportType: saved.report_type,
                        title: saved.title,
                        startDate: saved.start_date,
                        endDate: saved.end_date,
                        projectId: saved.project_id ?? '',
                        generatedContent: saved.edited_content,
                      },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Open saved report ${saved.title}`}
                  style={({ pressed }) => [
                    styles.savedCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {saved.title}
                    </Text>
                    <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                      {saved.start_date} – {saved.end_date} · {saved.report_type}
                    </Text>
                  </View>
                  <ChevronRight size={16} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    gap: SPACING.lg,
  },
  chipRow: {
    gap: SPACING.sm,
  },
  shortcutRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  shortcutCard: {
    flex: 1,
    minHeight: 52,
    borderRadius: RADII.input,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  barChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 112,
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    height: '100%',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    maxWidth: 26,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
  },
  projHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  projNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  projTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  projFill: {
    height: '100%',
    borderRadius: 4,
  },
  savedCard: {
    minHeight: 56,
    borderRadius: RADII.input,
    borderWidth: 1,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
});
