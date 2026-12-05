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

// ============================================================================
// Work Memory Domain Entities (Phase 1 — MOR-001)
// Note: WorkMemorySyncEntityType will be merged into SyncEntityType in MOR-005
// when SYNC_ENTITY_ORDER and syncEngine PULL_TABLES are extended.
// ============================================================================

export type WorkMemorySyncEntityType =
  | 'memory_sources'
  | 'memory_items'
  | 'memory_relations'
  | 'ai_artifacts';

export type MemoryKind =
  | 'note'
  | 'decision'
  | 'blocker'
  | 'learning'
  | 'next_step'
  | 'resource';

export type MemoryStatus = 'active' | 'resolved' | 'completed' | 'archived';

export type MemoryReviewStatus = 'approved' | 'draft' | 'rejected';

export type MemoryImportance = 'low' | 'normal' | 'high';

export type MemorySourceType =
  | 'manual'
  | 'timer'
  | 'voice'
  | 'link'
  | 'document'
  | 'ai_smart_capture'
  | 'github_import';

export type MemoryRelationType =
  | 'resolves'
  | 'blocks'
  | 'relates_to'
  | 'derived_from'
  | 'supersedes'
  | 'follows_up'
  | 'evidences';

export type AiArtifactType =
  | 'project_summary'
  | 'ask_answer'
  | 'smart_capture_preview';

export type AiArtifactStatus = 'draft' | 'saved' | 'dismissed';

export type AiCitationEntityType =
  | 'activity'
  | 'memory_item'
  | 'daily_note'
  | 'project';

export interface MemorySource {
  id: string;
  user_id: string;
  project_id: string | null;
  source_type: MemorySourceType;
  external_id: string | null;
  content_hash: string | null;
  source_url: string | null;
  raw_text: string;
  metadata_json: string;
  captured_at: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MemoryItem {
  id: string;
  user_id: string;
  project_id: string | null;
  activity_id: string | null;
  time_session_id: string | null;
  daily_note_id: string | null;
  source_id: string | null;
  kind: MemoryKind;
  title: string;
  body: string;
  status: MemoryStatus;
  review_status: MemoryReviewStatus;
  importance: MemoryImportance;
  resource_url: string | null;
  tags_json: string;
  metadata_json: string;
  memory_date: string;
  occurred_at: string;
  resolved_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MemoryRelation {
  id: string;
  user_id: string;
  from_memory_id: string;
  to_memory_id: string | null;
  to_activity_id: string | null;
  relation_type: MemoryRelationType;
  note: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AiCitation {
  entity_type: AiCitationEntityType;
  entity_id: string;
  title: string;
  date_label: string;
  excerpt: string;
}

export interface AiArtifact {
  id: string;
  user_id: string;
  project_id: string | null;
  artifact_type: AiArtifactType;
  prompt_text: string;
  title: string;
  content: string;
  citations_json: string;
  source_snapshot_at: string;
  provider: string;
  model: string;
  status: AiArtifactStatus;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type AIArtifact = AiArtifact;

export interface MemoryItemWithRelations extends MemoryItem {
  project: Project | null;
  source: MemorySource | null;
  outgoing_relations: MemoryRelation[];
  incoming_relations: MemoryRelation[];
}
