import type { Activity, DailyNote, Project, TimeSession } from '@/domain/entities';
import { calculateNonOverlappingTrackedSeconds } from '@/domain/services/intervals';
import {
  addDays,
  formatDurationCompact,
  formatFullDate,
  parseLocalDate,
} from '@/shared/utils/dates';

export interface ProjectBreakdownItem {
  projectId: string | null;
  projectName: string;
  color: string;
  durationSeconds: number;
  activityCount: number;
  sharePercent: number;
}

export interface DailyBucket {
  date: string;
  label: string;
  durationSeconds: number;
  activityCount: number;
}

export interface ReportActivityItem {
  id: string;
  title: string;
  projectName: string | null;
  activityDate: string;
  durationSeconds: number;
  status: 'completed' | 'in_progress';
  source: 'quick_note' | 'timer' | 'manual';
}

export interface DailyReportData {
  date: string;
  totalSeconds: number;
  timerSeconds: number;
  manualSeconds: number;
  hadOverlap: boolean;
  activityCount: number;
  completedActivities: ReportActivityItem[];
  inProgressActivities: ReportActivityItem[];
  projectBreakdown: ProjectBreakdownItem[];
  reflection: DailyNote | null;
  generatedText: string;
}

export interface WeeklyReportData {
  startDate: string;
  endDate: string;
  totalSeconds: number;
  timerSeconds: number;
  manualSeconds: number;
  hadOverlap: boolean;
  activeDays: number;
  activityCount: number;
  previousPeriodSeconds: number | null;
  deltaSeconds: number | null;
  dailyDistribution: DailyBucket[];
  projectBreakdown: ProjectBreakdownItem[];
  highlights: ReportActivityItem[];
  inProgressActivities: ReportActivityItem[];
  reflections: DailyNote[];
  generatedText: string;
}

export interface ReportBuilderInput {
  activities: Activity[];
  sessions: TimeSession[];
  projects: Project[];
  dailyNotes: DailyNote[];
}

function buildProjectBreakdown(
  activities: Activity[],
  sessionsByActivity: Map<string, TimeSession[]>,
  projectsById: Map<string, Project>,
  totalWallClockSeconds: number
): ProjectBreakdownItem[] {
  const buckets = new Map<
    string,
    { projectId: string | null; projectName: string; color: string; durationSeconds: number; activityCount: number }
  >();

  for (const act of activities) {
    const project = act.project_id ? projectsById.get(act.project_id) ?? null : null;
    const key = project ? project.id : '__unassigned__';
    const actSessions = sessionsByActivity.get(act.id) ?? [];
    const actDuration = calculateNonOverlappingTrackedSeconds(actSessions).totalSeconds;

    const existing = buckets.get(key);
    if (existing) {
      existing.durationSeconds += actDuration;
      existing.activityCount += 1;
    } else {
      buckets.set(key, {
        projectId: project ? project.id : null,
        projectName: project ? project.name : 'Unassigned',
        color: project ? project.color : 'slate',
        durationSeconds: actDuration,
        activityCount: 1,
      });
    }
  }

  const denominator = totalWallClockSeconds > 0 ? totalWallClockSeconds : 1;
  return Array.from(buckets.values())
    .sort((a, b) => b.durationSeconds - a.durationSeconds || b.activityCount - a.activityCount)
    .map((b) => ({
      ...b,
      sharePercent: totalWallClockSeconds > 0 ? Math.min(100, Math.round((b.durationSeconds / denominator) * 100)) : 0,
    }));
}

function toReportItems(
  activities: Activity[],
  sessionsByActivity: Map<string, TimeSession[]>,
  projectsById: Map<string, Project>
): ReportActivityItem[] {
  return activities.map((a) => {
    const proj = a.project_id ? projectsById.get(a.project_id) ?? null : null;
    const dur = calculateNonOverlappingTrackedSeconds(sessionsByActivity.get(a.id) ?? []).totalSeconds;
    return {
      id: a.id,
      title: a.title,
      projectName: proj ? proj.name : null,
      activityDate: a.activity_date,
      durationSeconds: dur,
      status: a.status,
      source: a.source,
    };
  });
}

export function buildDailyReport(date: string, input: ReportBuilderInput, projectFilterId?: string | null): DailyReportData {
  const projectsById = new Map(input.projects.map((p) => [p.id, p]));
  const dayActivities = input.activities.filter(
    (a) =>
      !a.deleted_at &&
      a.activity_date === date &&
      (!projectFilterId || a.project_id === projectFilterId)
  );
  const activityIds = new Set(dayActivities.map((a) => a.id));

  const daySessions = input.sessions.filter(
    (s) => !s.deleted_at && s.status === 'completed' && activityIds.has(s.activity_id)
  );
  const sessionsByActivity = new Map<string, TimeSession[]>();
  for (const s of daySessions) {
    const arr = sessionsByActivity.get(s.activity_id) ?? [];
    arr.push(s);
    sessionsByActivity.set(s.activity_id, arr);
  }

  const totals = calculateNonOverlappingTrackedSeconds(daySessions);
  const items = toReportItems(dayActivities, sessionsByActivity, projectsById);
  const completedActivities = items.filter((i) => i.status === 'completed');
  const inProgressActivities = items.filter((i) => i.status === 'in_progress');
  const projectBreakdown = buildProjectBreakdown(
    dayActivities,
    sessionsByActivity,
    projectsById,
    totals.totalSeconds
  );
  const reflection =
    input.dailyNotes.find((n) => !n.deleted_at && n.note_date === date) ?? null;

  const lines: string[] = [
    `Daily Work Report — ${formatFullDate(date)}`,
    `Total Tracked: ${formatDurationCompact(totals.totalSeconds)} · Activities: ${dayActivities.length}`,
  ];

  if (totals.timerSeconds > 0 && totals.manualSeconds > 0) {
    lines.push(
      `Breakdown: ${formatDurationCompact(totals.timerSeconds)} timed, ${formatDurationCompact(totals.manualSeconds)} logged manually`
    );
  }
  if (totals.hadOverlap) {
    lines.push('Note: Overlapping time sessions were merged to avoid double-counting.');
  }

  if (projectBreakdown.length > 0) {
    lines.push('', 'Projects:');
    for (const p of projectBreakdown) {
      lines.push(`- ${p.projectName}: ${formatDurationCompact(p.durationSeconds)} (${p.activityCount})`);
    }
  }

  if (completedActivities.length > 0) {
    lines.push('', 'Completed Work:');
    for (const a of completedActivities) {
      const projTag = a.projectName ? ` [${a.projectName}]` : '';
      const durTag = a.durationSeconds > 0 ? ` — ${formatDurationCompact(a.durationSeconds)}` : '';
      lines.push(`• ${a.title}${projTag}${durTag}`);
    }
  }

  if (inProgressActivities.length > 0) {
    lines.push('', 'In Progress / Needs Follow-up:');
    for (const a of inProgressActivities) {
      const projTag = a.projectName ? ` [${a.projectName}]` : '';
      const durTag = a.durationSeconds > 0 ? ` — ${formatDurationCompact(a.durationSeconds)}` : '';
      lines.push(`• ${a.title}${projTag}${durTag}`);
    }
  }

  if (reflection && (reflection.went_well || reflection.needs_attention || reflection.general_note)) {
    lines.push('', 'Daily Reflection:');
    if (reflection.went_well.trim()) lines.push(`Went well: ${reflection.went_well.trim()}`);
    if (reflection.needs_attention.trim()) lines.push(`Attention tomorrow: ${reflection.needs_attention.trim()}`);
    if (reflection.general_note.trim()) lines.push(`Notes: ${reflection.general_note.trim()}`);
  }

  if (dayActivities.length === 0 && !reflection) {
    lines.push('', 'No work activities or reflections recorded for this date.');
  }

  return {
    date,
    totalSeconds: totals.totalSeconds,
    timerSeconds: totals.timerSeconds,
    manualSeconds: totals.manualSeconds,
    hadOverlap: totals.hadOverlap,
    activityCount: dayActivities.length,
    completedActivities,
    inProgressActivities,
    projectBreakdown,
    reflection,
    generatedText: lines.join('\n'),
  };
}

export function buildPeriodReport(
  startDate: string,
  endDate: string,
  input: ReportBuilderInput,
  projectFilterId?: string | null
): WeeklyReportData {
  const projectsById = new Map(input.projects.map((p) => [p.id, p]));
  const periodActivities = input.activities.filter(
    (a) =>
      !a.deleted_at &&
      a.activity_date >= startDate &&
      a.activity_date <= endDate &&
      (!projectFilterId || a.project_id === projectFilterId)
  );
  const activityIds = new Set(periodActivities.map((a) => a.id));
  const periodSessions = input.sessions.filter(
    (s) => !s.deleted_at && s.status === 'completed' && activityIds.has(s.activity_id)
  );

  const sessionsByActivity = new Map<string, TimeSession[]>();
  for (const s of periodSessions) {
    const arr = sessionsByActivity.get(s.activity_id) ?? [];
    arr.push(s);
    sessionsByActivity.set(s.activity_id, arr);
  }

  const totals = calculateNonOverlappingTrackedSeconds(periodSessions);

  // Build daily buckets across [startDate, endDate]
  const dailyDistribution: DailyBucket[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 62) {
    const dayActs = periodActivities.filter((a) => a.activity_date === cursor);
    const dayIds = new Set(dayActs.map((a) => a.id));
    const daySess = periodSessions.filter((s) => dayIds.has(s.activity_id));
    const daySecs = calculateNonOverlappingTrackedSeconds(daySess).totalSeconds;
    const d = parseLocalDate(cursor);
    dailyDistribution.push({
      date: cursor,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      durationSeconds: daySecs,
      activityCount: dayActs.length,
    });
    cursor = addDays(cursor, 1);
    guard += 1;
  }

  const activeDays = dailyDistribution.filter((d) => d.activityCount > 0 || d.durationSeconds > 0).length;

  // Equivalent prior period comparison
  const spanDays = dailyDistribution.length;
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -(spanDays - 1));
  const prevActivities = input.activities.filter(
    (a) =>
      !a.deleted_at &&
      a.activity_date >= prevStart &&
      a.activity_date <= prevEnd &&
      (!projectFilterId || a.project_id === projectFilterId)
  );
  const prevIds = new Set(prevActivities.map((a) => a.id));
  const prevSessions = input.sessions.filter(
    (s) => !s.deleted_at && s.status === 'completed' && prevIds.has(s.activity_id)
  );
  const previousPeriodSeconds =
    prevActivities.length > 0 || prevSessions.length > 0
      ? calculateNonOverlappingTrackedSeconds(prevSessions).totalSeconds
      : null;
  const deltaSeconds =
    previousPeriodSeconds !== null ? totals.totalSeconds - previousPeriodSeconds : null;

  const projectBreakdown = buildProjectBreakdown(
    periodActivities,
    sessionsByActivity,
    projectsById,
    totals.totalSeconds
  );

  const items = toReportItems(periodActivities, sessionsByActivity, projectsById);
  const highlights = items
    .filter((i) => i.status === 'completed')
    .sort((a, b) => b.durationSeconds - a.durationSeconds);
  const inProgressActivities = items.filter((i) => i.status === 'in_progress');
  const reflections = input.dailyNotes
    .filter((n) => !n.deleted_at && n.note_date >= startDate && n.note_date <= endDate)
    .filter((n) => n.went_well.trim() || n.needs_attention.trim() || n.general_note.trim())
    .sort((a, b) => a.note_date.localeCompare(b.note_date));

  const lines: string[] = [
    `Work Report (${startDate} to ${endDate})`,
    `Total Tracked: ${formatDurationCompact(totals.totalSeconds)} · Active Days: ${activeDays}/${spanDays} · Activities: ${periodActivities.length}`,
  ];

  if (projectBreakdown.length > 0) {
    lines.push('', 'Project Distribution:');
    for (const p of projectBreakdown) {
      lines.push(`- ${p.projectName}: ${formatDurationCompact(p.durationSeconds)} (${p.sharePercent}%)`);
    }
  }

  if (highlights.length > 0) {
    lines.push('', 'Completed Highlights:');
    for (const h of highlights) {
      const projTag = h.projectName ? ` [${h.projectName}]` : '';
      const durTag = h.durationSeconds > 0 ? ` — ${formatDurationCompact(h.durationSeconds)}` : '';
      lines.push(`• ${h.title}${projTag}${durTag} (${h.activityDate})`);
    }
  }

  if (inProgressActivities.length > 0) {
    lines.push('', 'Remaining / In Progress:');
    for (const a of inProgressActivities) {
      const projTag = a.projectName ? ` [${a.projectName}]` : '';
      lines.push(`• ${a.title}${projTag}`);
    }
  }

  if (reflections.length > 0) {
    lines.push('', 'Reflection Notes:');
    for (const r of reflections) {
      const parts = [r.went_well.trim(), r.needs_attention.trim(), r.general_note.trim()].filter(Boolean);
      lines.push(`- ${r.note_date}: ${parts.join(' | ')}`);
    }
  }

  if (periodActivities.length === 0 && reflections.length === 0) {
    lines.push('', 'No recorded work activities in this date range.');
  }

  return {
    startDate,
    endDate,
    totalSeconds: totals.totalSeconds,
    timerSeconds: totals.timerSeconds,
    manualSeconds: totals.manualSeconds,
    hadOverlap: totals.hadOverlap,
    activeDays,
    activityCount: periodActivities.length,
    previousPeriodSeconds,
    deltaSeconds,
    dailyDistribution,
    projectBreakdown,
    highlights,
    inProgressActivities,
    reflections,
    generatedText: lines.join('\n'),
  };
}
