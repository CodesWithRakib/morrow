import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  cancelAllScheduledNotificationsAsync,
  getAllScheduledNotificationsAsync,
  getNotificationChannelAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';
import type { ReminderPreference } from '@/domain/entities';
import { logger } from '@/shared/utils/logger';

export const MORROW_REMINDER_CHANNEL_ID = 'morrow-reminders';

setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let scheduleQueue: Promise<unknown> = Promise.resolve();
let channelLookupPromise: Promise<string | undefined> | null = null;

function runSerializedSchedule<T>(work: () => Promise<T>): Promise<T> {
  const next = scheduleQueue.then(work, work);
  scheduleQueue = next.catch(() => undefined);
  return next;
}

export function isTimeWithinQuietHours(
  localTime: string,
  quietStart: string,
  quietEnd: string
): boolean {
  const toMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const target = toMinutes(localTime);
  const start = toMinutes(quietStart);
  const end = toMinutes(quietEnd);

  if (start === end) return false;
  if (start < end) {
    return target >= start && target < end;
  }
  // Wraps midnight (e.g. 22:00 -> 08:00)
  return target >= start || target < end;
}

export async function getNotificationPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined'
> {
  if (Platform.OS === 'web') return 'undetermined';
  try {
    const settings = await getPermissionsAsync();
    if (settings.granted) return 'granted';
    if (settings.canAskAgain === false || settings.status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function requestNotificationPermissionContextually(): Promise<
  'granted' | 'denied'
> {
  if (Platform.OS === 'web') return 'denied';
  try {
    const current = await getPermissionsAsync();
    if (current.granted) return 'granted';
    if (!current.canAskAgain) return 'denied';

    const next = await requestPermissionsAsync();
    return next.granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

async function ensureAndroidChannelSafe(): Promise<string | undefined> {
  if (Platform.OS !== 'android') return undefined;
  if (channelLookupPromise) {
    return channelLookupPromise;
  }

  channelLookupPromise = (async () => {
    try {
      if (typeof getNotificationChannelAsync === 'function') {
        const existing = await getNotificationChannelAsync(MORROW_REMINDER_CHANNEL_ID);
        if (existing) {
          return MORROW_REMINDER_CHANNEL_ID;
        }
      }
      if (typeof setNotificationChannelAsync === 'function') {
        const created = await setNotificationChannelAsync(MORROW_REMINDER_CHANNEL_ID, {
          name: 'Morrow Reminders',
          importance: AndroidImportance.DEFAULT,
        });
        return created ? MORROW_REMINDER_CHANNEL_ID : undefined;
      }
      return undefined;
    } catch (err) {
      logger.warn('Android notification channel unavailable; falling back to default channel.', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return undefined;
    }
  })();

  const result = await channelLookupPromise;
  if (!result) {
    // Allow retry on subsequent explicit attempt if system settings change later
    channelLookupPromise = null;
  }
  return result;
}

export async function getScheduledNotificationsCount(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const items = await getAllScheduledNotificationsAsync();
    return items.length;
  } catch {
    return 0;
  }
}

export interface SyncScheduleSummary {
  scheduledCount: number;
  skippedQuietHoursCount: number;
  schedulerWarning?: string;
}

/**
 * Cancels all existing Morrow reminder schedules first to prevent duplicates,
 * then schedules enabled reminders outside quiet hours. Serialized to prevent
 * concurrent toggles from interleaving cancels and schedules.
 */
export function syncReminderSchedules(
  reminders: ReminderPreference[]
): Promise<SyncScheduleSummary> {
  return runSerializedSchedule(async () => {
    if (Platform.OS === 'web') {
      return { scheduledCount: 0, skippedQuietHoursCount: 0 };
    }

    try {
      await cancelAllScheduledNotificationsAsync();
    } catch (err) {
      logger.warn('Unable to clear previous notification schedules.', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }

    const activeCandidates = reminders.filter((r) => r.enabled);
    if (activeCandidates.length === 0) {
      return { scheduledCount: 0, skippedQuietHoursCount: 0 };
    }

    let granted = false;
    try {
      const perm = await getPermissionsAsync();
      granted = Boolean(perm.granted);
    } catch {
      granted = false;
    }
    if (!granted) {
      return { scheduledCount: 0, skippedQuietHoursCount: 0 };
    }

    const schedulable = activeCandidates.filter((r) => {
      if (
        r.quiet_hours_enabled &&
        isTimeWithinQuietHours(r.local_time, r.quiet_start, r.quiet_end)
      ) {
        return false;
      }
      return true;
    });
    const skippedQuietHoursCount = activeCandidates.length - schedulable.length;

    if (schedulable.length === 0) {
      return { scheduledCount: 0, skippedQuietHoursCount };
    }

    const channelId = await ensureAndroidChannelSafe();
    let scheduledCount = 0;

    for (const r of schedulable) {
      const [hStr, mStr] = r.local_time.split(':');
      const hour = Number.parseInt(hStr ?? '18', 10);
      const minute = Number.parseInt(mStr ?? '0', 10);

      const content =
        r.type === 'daily_log'
          ? {
              title: 'Morrow · Daily Check-in',
              body: 'Take a calm moment to remember what you worked on today.',
            }
          : {
              title: 'Morrow · Pending Work',
              body: 'Review unfinished work or wrap up with a quick Daily Reflection.',
            };

      try {
        await scheduleNotificationAsync({
          content,
          trigger: {
            type: SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
            ...(channelId ? { channelId } : {}),
          },
        });
        scheduledCount += 1;
      } catch (firstErr) {
        if (channelId) {
          try {
            await scheduleNotificationAsync({
              content,
              trigger: {
                type: SchedulableTriggerInputTypes.DAILY,
                hour,
                minute,
              },
            });
            scheduledCount += 1;
            continue;
          } catch {
            // Fall through to warning
          }
        }
        return {
          scheduledCount,
          skippedQuietHoursCount,
          schedulerWarning:
            firstErr instanceof Error
              ? firstErr.message
              : 'Android could not schedule this reminder.',
        };
      }
    }

    return { scheduledCount, skippedQuietHoursCount };
  });
}

export interface TestNotificationResult {
  sent: boolean;
  reason?: string;
}

/**
 * Sends a one-off local test notification to verify Android tray delivery
 * and foreground presentation without touching repeating reminder schedules.
 */
export async function sendTestNotification(): Promise<TestNotificationResult> {
  if (Platform.OS === 'web') {
    return {
      sent: false,
      reason: 'System notifications are only supported on Android and iOS devices.',
    };
  }

  let status = await getNotificationPermissionStatus();
  if (status === 'undetermined') {
    status = await requestNotificationPermissionContextually();
  }
  if (status !== 'granted') {
    return {
      sent: false,
      reason: 'Notification permission is disabled in Android system settings.',
    };
  }

  try {
    const channelId = await ensureAndroidChannelSafe();
    const content = {
      title: 'Morrow · Test Notification',
      body: 'Scheduled reminders appear here in your Android notification tray.',
      data: { kind: 'test_notification' },
    };
    try {
      await scheduleNotificationAsync({
        content,
        trigger:
          Platform.OS === 'android'
            ? {
                type: SchedulableTriggerInputTypes.TIME_INTERVAL,
                seconds: 1,
                repeats: false,
                ...(channelId ? { channelId } : {}),
              }
            : null,
      });
    } catch {
      await scheduleNotificationAsync({
        content,
        trigger: null,
      });
    }
    return { sent: true };
  } catch (e) {
    return {
      sent: false,
      reason: e instanceof Error ? e.message : 'Unable to deliver test notification.',
    };
  }
}
