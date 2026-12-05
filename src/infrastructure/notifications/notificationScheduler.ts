import {
  AndroidImportance,
  SchedulableTriggerInputTypes,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';
import type { ReminderPreference } from '@/domain/entities';

setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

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
  const settings = await getPermissionsAsync();
  if (settings.granted) return 'granted';
  if (settings.canAskAgain === false || settings.status === 'denied') return 'denied';
  return 'undetermined';
}

export async function requestNotificationPermissionContextually(): Promise<
  'granted' | 'denied'
> {
  if (Platform.OS === 'web') return 'denied';
  const current = await getPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'denied';

  const next = await requestPermissionsAsync();
  return next.granted ? 'granted' : 'denied';
}

/**
 * Cancels all existing Morrow reminder schedules first to prevent duplicates,
 * then schedules enabled reminders outside quiet hours.
 */
export async function syncReminderSchedules(reminders: ReminderPreference[]): Promise<void> {
  if (Platform.OS === 'web') return;

  await cancelAllScheduledNotificationsAsync();

  const perm = await getPermissionsAsync();
  if (!perm.granted) return;

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync('morrow-reminders', {
      name: 'Morrow Reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }

  for (const r of reminders) {
    if (!r.enabled) continue;
    if (
      r.quiet_hours_enabled &&
      isTimeWithinQuietHours(r.local_time, r.quiet_start, r.quiet_end)
    ) {
      continue;
    }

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

    await scheduleNotificationAsync({
      content,
      trigger: {
        type: SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: Platform.OS === 'android' ? 'morrow-reminders' : undefined,
      },
    });
  }
}
