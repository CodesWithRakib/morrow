export type WorkType = 'developer' | 'freelancer' | 'both' | 'other';
export type WorkingStyle = 'deep_focus' | 'client_retainers' | 'mixed' | 'flexible';
export type ThemePreference = 'system' | 'light' | 'dark';

export type ProjectType = 'client' | 'product' | 'internal' | 'learning';
export type ProjectStatus = 'active' | 'archived';
export type ProjectColorKey =
  | 'olive'
  | 'clay'
  | 'slate'
  | 'moss'
  | 'ochre'
  | 'plum'
  | 'espresso'
  | 'cobalt';

export type ActivityStatus = 'completed' | 'in_progress';
export type ActivitySource = 'quick_note' | 'timer' | 'manual';

export type TimeSessionSource = 'timer' | 'manual';
export type TimeSessionStatus = 'running' | 'paused' | 'completed' | 'discarded';

export type ReportType = 'daily' | 'weekly' | 'project' | 'custom';
export type ReminderType = 'daily_log' | 'pending_work';

export interface Profile {
  id: string;
  display_name: string;
  email: string;
  timezone: string;
  locale: string;
  work_type: WorkType;
  working_style: WorkingStyle;
  daily_target_minutes: number | null;
  theme_preference: ThemePreference;
  week_starts_on: 0 | 1;
  onboarding_completed: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string;
  project_type: ProjectType;
  color: ProjectColorKey;
  status: ProjectStatus;
  archived_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProjectWithStats extends Project {
  activity_count: number;
  total_duration_seconds: number;
  last_activity_date: string | null;
}

export interface Activity {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  description: string;
  activity_date: string;
  status: ActivityStatus;
  source: ActivitySource;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TimeSession {
  id: string;
  user_id: string;
  activity_id: string;
  source: TimeSessionSource;
  status: TimeSessionStatus;
  started_at: string | null;
  ended_at: string | null;
  paused_at: string | null;
  accumulated_paused_seconds: number;
  duration_seconds: number;
  clock_anomaly: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ActivityWithDetails extends Activity {
  project: Project | null;
  sessions: TimeSession[];
  total_duration_seconds: number;
}

export interface DailyNote {
  id: string;
  user_id: string;
  note_date: string;
  went_well: string;
  needs_attention: string;
  general_note: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SavedReport {
  id: string;
  user_id: string;
  report_type: ReportType;
  title: string;
  start_date: string;
  end_date: string;
  project_id: string | null;
  generated_content: string;
  edited_content: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ReminderPreference {
  id: string;
  user_id: string;
  type: ReminderType;
  enabled: boolean;
  local_time: string;
  quiet_hours_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface SyncMetadata {
  id: string;
  user_id: string;
  last_sync_at: string | null;
  sync_cursor: string | null;
  updated_at: string;
}

export type SyncEntityType =
  | 'profiles'
  | 'projects'
  | 'activities'
  | 'time_sessions'
  | 'daily_notes'
  | 'saved_reports'
  | 'reminders';

export interface SyncOutboxItem {
  id: string;
  user_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: 'upsert' | 'delete';
  payload_json: string;
  idempotency_key: string;
  attempts: number;
  next_retry_at: string;
  status: 'pending' | 'processing' | 'dead_letter';
  last_error: string | null;
  created_at: string;
}

export interface SyncConflict {
  id: string;
  user_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  local_payload_json: string;
  server_payload_json: string;
  detected_at: string;
  resolved_at: string | null;
}
