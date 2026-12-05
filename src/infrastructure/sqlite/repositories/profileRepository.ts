import type { Profile, ThemePreference, WorkType, WorkingStyle } from '@/domain/entities';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { enqueueOutboxMutation } from '@/infrastructure/sqlite/repositories/outboxHelper';
import { getDeviceTimezone } from '@/shared/utils/dates';

interface ProfileRow {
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
  onboarding_completed: number;
  version: number;
  created_at: string;
  updated_at: string;
}

function mapProfileRow(row: ProfileRow): Profile {
  return {
    ...row,
    onboarding_completed: row.onboarding_completed === 1,
  };
}

export const profileRepository = {
  async getById(userId: string): Promise<Profile | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<ProfileRow>(
      `SELECT * FROM profiles WHERE id = ?;`,
      userId
    );
    return row ? mapProfileRow(row) : null;
  },

  async seedFromRemote(profile: Profile): Promise<Profile> {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO profiles (
          id, display_name, email, timezone, locale, work_type, working_style,
          daily_target_minutes, theme_preference, week_starts_on, onboarding_completed,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          display_name = excluded.display_name,
          email = excluded.email,
          timezone = excluded.timezone,
          locale = excluded.locale,
          work_type = excluded.work_type,
          working_style = excluded.working_style,
          daily_target_minutes = excluded.daily_target_minutes,
          theme_preference = excluded.theme_preference,
          week_starts_on = excluded.week_starts_on,
          onboarding_completed = excluded.onboarding_completed,
          version = excluded.version,
          updated_at = excluded.updated_at;`,
        profile.id,
        profile.display_name,
        profile.email,
        profile.timezone,
        profile.locale,
        profile.work_type,
        profile.working_style,
        profile.daily_target_minutes,
        profile.theme_preference,
        profile.week_starts_on,
        profile.onboarding_completed ? 1 : 0,
        profile.version,
        profile.created_at,
        profile.updated_at
      );
    });
    return profile;
  },

  async ensureProfile(params: {
    id: string;
    displayName: string;
    email: string;
  }): Promise<Profile> {
    const existing = await this.getById(params.id);
    if (existing) return existing;

    const now = new Date().toISOString();
    const profile: Profile = {
      id: params.id,
      display_name: params.displayName.trim() || 'Morrow User',
      email: params.email,
      timezone: getDeviceTimezone(),
      locale: 'en-US',
      work_type: 'developer',
      working_style: 'deep_focus',
      daily_target_minutes: 360,
      theme_preference: 'system',
      week_starts_on: 1,
      onboarding_completed: false,
      version: 1,
      created_at: now,
      updated_at: now,
    };

    const db = await getDatabase();
    let resultProfile = profile;
    await db.withTransactionAsync(async () => {
      const existingInside = await db.getFirstAsync<ProfileRow>(
        `SELECT * FROM profiles WHERE id = ?;`,
        params.id
      );
      if (existingInside) {
        resultProfile = mapProfileRow(existingInside);
        return;
      }

      await db.runAsync(
        `INSERT INTO profiles (
          id, display_name, email, timezone, locale, work_type, working_style,
          daily_target_minutes, theme_preference, week_starts_on, onboarding_completed,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        profile.id,
        profile.display_name,
        profile.email,
        profile.timezone,
        profile.locale,
        profile.work_type,
        profile.working_style,
        profile.daily_target_minutes,
        profile.theme_preference,
        profile.week_starts_on,
        0,
        profile.version,
        profile.created_at,
        profile.updated_at
      );
      await enqueueOutboxMutation(db, {
        userId: profile.id,
        entityType: 'profiles',
        entityId: profile.id,
        operation: 'upsert',
        payload: profile,
      });
    });

    return resultProfile;
  },

  async updateProfile(
    userId: string,
    patch: Partial<
      Pick<
        Profile,
        | 'display_name'
        | 'timezone'
        | 'work_type'
        | 'working_style'
        | 'daily_target_minutes'
        | 'theme_preference'
        | 'week_starts_on'
        | 'onboarding_completed'
      >
    >
  ): Promise<Profile | null> {
    const existing = await this.getById(userId);
    if (!existing) return null;

    const updated: Profile = {
      ...existing,
      ...patch,
      version: existing.version + 1,
      updated_at: new Date().toISOString(),
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE profiles SET
          display_name = ?, timezone = ?, work_type = ?, working_style = ?,
          daily_target_minutes = ?, theme_preference = ?, week_starts_on = ?,
          onboarding_completed = ?, version = ?, updated_at = ?
         WHERE id = ?;`,
        updated.display_name,
        updated.timezone,
        updated.work_type,
        updated.working_style,
        updated.daily_target_minutes,
        updated.theme_preference,
        updated.week_starts_on,
        updated.onboarding_completed ? 1 : 0,
        updated.version,
        updated.updated_at,
        userId
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'profiles',
        entityId: userId,
        operation: 'upsert',
        payload: updated,
      });
    });

    return updated;
  },
};
