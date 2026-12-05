import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { toLocalDateString } from '@/shared/utils/dates';

export interface MorrowExportPayload {
  schema_version: 1;
  exported_at: string;
  user_id: string;
  profile: unknown;
  projects: unknown[];
  activities: unknown[];
  time_sessions: unknown[];
  daily_notes: unknown[];
  saved_reports: unknown[];
  reminders: unknown[];
}

export async function buildUserExportPayload(userId: string): Promise<MorrowExportPayload> {
  const db = await getDatabase();
  const profile = await db.getFirstAsync(`SELECT * FROM profiles WHERE id = ?;`, userId);
  const projects = await db.getAllAsync(
    `SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL;`,
    userId
  );
  const activities = await db.getAllAsync(
    `SELECT * FROM activities WHERE user_id = ? AND deleted_at IS NULL;`,
    userId
  );
  const timeSessions = await db.getAllAsync(
    `SELECT * FROM time_sessions WHERE user_id = ? AND deleted_at IS NULL;`,
    userId
  );
  const dailyNotes = await db.getAllAsync(
    `SELECT * FROM daily_notes WHERE user_id = ? AND deleted_at IS NULL;`,
    userId
  );
  const savedReports = await db.getAllAsync(
    `SELECT * FROM saved_reports WHERE user_id = ? AND deleted_at IS NULL;`,
    userId
  );
  const reminders = await db.getAllAsync(`SELECT * FROM reminders WHERE user_id = ?;`, userId);

  return {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    user_id: userId,
    profile,
    projects,
    activities,
    time_sessions: timeSessions,
    daily_notes: dailyNotes,
    saved_reports: savedReports,
    reminders,
  };
}

export async function exportAndShareUserData(userId: string): Promise<string> {
  const payload = await buildUserExportPayload(userId);
  const filename = `morrow-export-${toLocalDateString()}.json`;
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(JSON.stringify(payload, null, 2));

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export Morrow Data',
    });
  }

  return file.uri;
}
