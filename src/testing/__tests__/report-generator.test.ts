import type { Activity, DailyNote, Project, TimeSession } from '@/domain/entities';
import { buildDailyReport, buildPeriodReport } from '@/domain/services/reportGenerator';

const projectA: Project = {
  id: 'proj-a',
  user_id: 'u1',
  name: 'Client Portal',
  description: '',
  project_type: 'client',
  color: 'olive',
  status: 'active',
  archived_at: null,
  version: 1,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  deleted_at: null,
};

const activities: Activity[] = [
  {
    id: 'act-1',
    user_id: 'u1',
    project_id: 'proj-a',
    title: 'Shipped OAuth token refresh',
    description: '',
    activity_date: '2026-12-05',
    status: 'completed',
    source: 'timer',
    version: 1,
    created_at: '2026-12-05T09:00:00.000Z',
    updated_at: '2026-12-05T10:00:00.000Z',
    deleted_at: null,
  },
  {
    id: 'act-2',
    user_id: 'u1',
    project_id: null,
    title: 'Investigate caching issue',
    description: '',
    activity_date: '2026-12-05',
    status: 'in_progress',
    source: 'quick_note',
    version: 1,
    created_at: '2026-12-05T11:00:00.000Z',
    updated_at: '2026-12-05T11:00:00.000Z',
    deleted_at: null,
  },
];

const sessions: TimeSession[] = [
  {
    id: 'sess-1',
    user_id: 'u1',
    activity_id: 'act-1',
    source: 'timer',
    status: 'completed',
    started_at: '2026-12-05T09:00:00.000Z',
    ended_at: '2026-12-05T10:00:00.000Z',
    paused_at: null,
    accumulated_paused_seconds: 0,
    duration_seconds: 3600,
    clock_anomaly: false,
    version: 1,
    created_at: '2026-12-05T09:00:00.000Z',
    updated_at: '2026-12-05T10:00:00.000Z',
    deleted_at: null,
  },
];

const notes: DailyNote[] = [
  {
    id: 'note-1',
    user_id: 'u1',
    note_date: '2026-12-05',
    went_well: 'Auth flow passed all checks',
    needs_attention: 'Caching edge cases',
    general_note: '',
    version: 1,
    created_at: '2026-12-05T18:00:00.000Z',
    updated_at: '2026-12-05T18:00:00.000Z',
    deleted_at: null,
  },
];

describe('Deterministic Report Generator', () => {
  test('separates completed vs in-progress work and grounds totals in actual records', () => {
    const report = buildDailyReport('2026-12-05', {
      activities,
      sessions,
      projects: [projectA],
      dailyNotes: notes,
    });

    expect(report.totalSeconds).toBe(3600);
    expect(report.completedActivities).toHaveLength(1);
    expect(report.inProgressActivities).toHaveLength(1);
    expect(report.projectBreakdown).toHaveLength(2);
    expect(report.generatedText).toContain('Shipped OAuth token refresh');
    expect(report.generatedText).toContain('Investigate caching issue');
    expect(report.generatedText).toContain('Auth flow passed all checks');
  });

  test('never fabricates prior-period metrics or missing days in weekly reports', () => {
    const weekly = buildPeriodReport('2026-11-30', '2026-12-06', {
      activities,
      sessions,
      projects: [projectA],
      dailyNotes: notes,
    });

    expect(weekly.totalSeconds).toBe(3600);
    expect(weekly.activeDays).toBe(1);
    expect(weekly.dailyDistribution).toHaveLength(7);
    expect(weekly.previousPeriodSeconds).toBeNull();
    expect(weekly.deltaSeconds).toBeNull();
  });

  test('handles completely empty dates honestly', () => {
    const emptyDaily = buildDailyReport('2026-12-01', {
      activities,
      sessions,
      projects: [projectA],
      dailyNotes: notes,
    });

    expect(emptyDaily.totalSeconds).toBe(0);
    expect(emptyDaily.activityCount).toBe(0);
    expect(emptyDaily.generatedText).toContain('No work activities or reflections recorded');
  });
});
