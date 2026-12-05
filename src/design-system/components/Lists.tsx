import { Clock } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DurationText } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ActivityWithDetails, ProjectWithStats } from '@/domain/entities';
import { useUiStore } from '@/features/shared/uiStore';
import {
  formatDateHeading,
  formatDurationCompact,
  formatTimeOfDay,
} from '@/shared/utils/dates';

export interface DateHeaderProps {
  date: string;
  totalSeconds: number;
  todayStr?: string;
}

export const DateHeader = React.memo(function DateHeader({
  date,
  totalSeconds,
  todayStr,
}: DateHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.dateHeader, { borderBottomColor: colors.border }]}>
      <Text style={[TYPOGRAPHY.label, { color: colors.muted, fontWeight: '600' }]}>
        {formatDateHeading(date, todayStr)}
      </Text>
      {totalSeconds > 0 ? (
        <DurationText seconds={totalSeconds} variant="label" color={colors.muted} />
      ) : null}
    </View>
  );
});

export interface ActivityRowProps {
  activity: ActivityWithDetails;
  onPress: () => void;
  showDivider?: boolean;
  highlightQuery?: string;
}

function HighlightedTitle({
  text,
  query,
  baseColor,
  highlightBg,
}: {
  text: string;
  query?: string;
  baseColor: string;
  highlightBg: string;
}) {
  if (!query || !query.trim()) {
    return (
      <Text style={[TYPOGRAPHY.bodyLarge, { color: baseColor, fontWeight: '500' }]} numberOfLines={2}>
        {text}
      </Text>
    );
  }
  const q = query.trim();
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) {
    return (
      <Text style={[TYPOGRAPHY.bodyLarge, { color: baseColor, fontWeight: '500' }]} numberOfLines={2}>
        {text}
      </Text>
    );
  }

  return (
    <Text style={[TYPOGRAPHY.bodyLarge, { color: baseColor, fontWeight: '500' }]} numberOfLines={2}>
      {text.slice(0, idx)}
      <Text style={{ backgroundColor: highlightBg }}>{text.slice(idx, idx + q.length)}</Text>
      {text.slice(idx + q.length)}
    </Text>
  );
}

export const ActivityRow = React.memo(function ActivityRow({
  activity,
  onPress,
  showDivider = true,
  highlightQuery,
}: ActivityRowProps) {
  const { colors, isDark } = useTheme();
  const timeFormat = useUiStore((s) => s.timeFormatPreference);
  const projectColor = activity.project
    ? resolveProjectColor(activity.project.color, isDark)
    : null;
  const timeLabel = formatTimeOfDay(activity.created_at, timeFormat);
  const spokenDuration =
    activity.total_duration_seconds > 0
      ? `, ${formatDurationCompact(activity.total_duration_seconds)}`
      : ', note';
  const spokenStatus = activity.status === 'in_progress' ? ', in progress' : '';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${activity.title}${activity.project ? `, project ${activity.project.name}` : ''}${timeLabel ? `, at ${timeLabel}` : ''}${spokenDuration}${spokenStatus}`}
      style={({ pressed }) => [
        styles.activityRow,
        showDivider && { borderBottomWidth: 1, borderBottomColor: colors.border },
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View style={styles.activityLeft}>
        <HighlightedTitle
          text={activity.title}
          query={highlightQuery}
          baseColor={colors.foreground}
          highlightBg={isDark ? 'rgba(167, 173, 139, 0.25)' : 'rgba(119, 124, 99, 0.2)'}
        />
        <View style={styles.metaRow}>
          {activity.project ? (
            <View style={styles.projectInline}>
              <View style={[styles.dot, { backgroundColor: projectColor ?? colors.primaryOlive }]} />
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]} numberOfLines={1}>
                {activity.project.name}
              </Text>
            </View>
          ) : (
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Personal note</Text>
          )}
          {timeLabel ? (
            <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>· {timeLabel}</Text>
          ) : null}
          {activity.status === 'in_progress' ? (
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: colors.secondarySurface },
              ]}
            >
              <Text style={[TYPOGRAPHY.micro, { color: colors.clayAccent }]}>In progress</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.activityRight}>
        {activity.total_duration_seconds > 0 ? (
          <View style={styles.durationPill}>
            <Clock size={12} color={colors.muted} />
            <DurationText
              seconds={activity.total_duration_seconds}
              variant="label"
              color={colors.foreground}
            />
          </View>
        ) : (
          <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>Note</Text>
        )}
      </View>
    </Pressable>
  );
});

export interface ProjectRowProps {
  project: ProjectWithStats;
  onPress: () => void;
  showDivider?: boolean;
}

export const ProjectRow = React.memo(function ProjectRow({
  project,
  onPress,
  showDivider = true,
}: ProjectRowProps) {
  const { colors, isDark } = useTheme();
  const swatch = resolveProjectColor(project.color, isDark);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Project ${project.name}, ${project.activity_count} activities, ${formatDurationCompact(project.total_duration_seconds)}${project.last_activity_date ? `, last active ${project.last_activity_date}` : ''}`}
      style={({ pressed }) => [
        styles.projectRow,
        showDivider && { borderBottomWidth: 1, borderBottomColor: colors.border },
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View style={[styles.projectBar, { backgroundColor: swatch }]} />
      <View style={styles.projectBody}>
        <View style={styles.projectTitleLine}>
          <Text
            style={[TYPOGRAPHY.bodyLarge, { color: colors.foreground, fontWeight: '600', flex: 1 }]}
            numberOfLines={1}
          >
            {project.name}
          </Text>
          <DurationText
            seconds={project.total_duration_seconds}
            variant="label"
            color={colors.foreground}
          />
        </View>
        {project.description ? (
          <Text style={[TYPOGRAPHY.body, { color: colors.muted }]} numberOfLines={1}>
            {project.description}
          </Text>
        ) : null}
        <Text style={[TYPOGRAPHY.micro, TABULAR_NUMS_STYLE, { color: colors.muted }]}>
          {project.activity_count} {project.activity_count === 1 ? 'activity' : 'activities'}
          {project.last_activity_date ? ` · Last active ${project.last_activity_date}` : ' · No entries yet'}
        </Text>
      </View>
    </Pressable>
  );
});

export interface ReportSectionProps {
  title: string;
  children: React.ReactNode;
}

export function ReportSection({ title, children }: ReportSectionProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.reportSection, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  dateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    marginTop: SPACING.md,
  },
  activityRow: {
    minHeight: TOUCH_TARGET.minHeight + 12,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  activityLeft: {
    flex: 1,
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  projectInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusBadge: {
    borderRadius: RADII.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  activityRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  projectRow: {
    minHeight: TOUCH_TARGET.minHeight + 18,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  projectBar: {
    width: 4,
    height: 36,
    borderRadius: 2,
  },
  projectBody: {
    flex: 1,
    gap: 3,
  },
  projectTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  reportSection: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
  },
});
