import * as Notifications from 'expo-notifications';
import type { ReminderPreference } from '@/domain/entities';
import {
  isTimeWithinQuietHours,
  sendTestNotification,
  syncReminderSchedules,
} from '@/infrastructure/notifications/notificationScheduler';
import {
  loadTimeFormatPreference,
  saveTimeFormatPreference,
} from '@/infrastructure/preferences/devicePreferences';
import { useUiStore } from '@/features/shared/uiStore';
import {
  formatClockTime,
  formatPersonalizedGreeting,
  formatTimeOfDay,
  getDeviceTimezoneSummary,
} from '@/shared/utils/dates';

describe('Notification Scheduling, Quiet Hours, Time Format & Timezone', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('correctly identifies times inside overnight and daytime quiet hours', () => {
    expect(isTimeWithinQuietHours('23:30', '22:00', '08:00')).toBe(true);
    expect(isTimeWithinQuietHours('06:15', '22:00', '08:00')).toBe(true);
    expect(isTimeWithinQuietHours('18:00', '22:00', '08:00')).toBe(false);
    expect(isTimeWithinQuietHours('13:00', '12:00', '14:00')).toBe(true);
  });

  test('cancels existing schedules before scheduling and skips reminders inside quiet hours', async () => {
    const reminders: ReminderPreference[] = [
      {
        id: 'r1',
        user_id: 'u1',
        type: 'daily_log',
        enabled: true,
        local_time: '18:00',
        quiet_hours_enabled: true,
        quiet_start: '22:00',
        quiet_end: '08:00',
        version: 1,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'r2',
        user_id: 'u1',
        type: 'pending_work',
        enabled: true,
        local_time: '23:00',
        quiet_hours_enabled: true,
        quiet_start: '22:00',
        quiet_end: '08:00',
        version: 1,
        created_at: '',
        updated_at: '',
      },
    ];

    const summary = await syncReminderSchedules(reminders);

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({ scheduledCount: 1, skippedQuietHoursCount: 1 });
  });

  test('leaves zero scheduled notifications when all reminders are disabled', async () => {
    const reminders: ReminderPreference[] = [
      {
        id: 'r1',
        user_id: 'u1',
        type: 'daily_log',
        enabled: false,
        local_time: '18:00',
        quiet_hours_enabled: false,
        quiet_start: '22:00',
        quiet_end: '08:00',
        version: 2,
        created_at: '',
        updated_at: '',
      },
    ];

    const summary = await syncReminderSchedules(reminders);

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(summary.scheduledCount).toBe(0);
  });

  test('falls back cleanly when Android setNotificationChannelAsync rejects', async () => {
    (Notifications.setNotificationChannelAsync as jest.Mock).mockRejectedValueOnce(
      new Error("Call to function 'ExpoNotificationChannelManager.setNotificationChannelAsync' has been rejected")
    );

    const reminders: ReminderPreference[] = [
      {
        id: 'r1',
        user_id: 'u1',
        type: 'daily_log',
        enabled: true,
        local_time: '09:30',
        quiet_hours_enabled: false,
        quiet_start: '22:00',
        quiet_end: '08:00',
        version: 1,
        created_at: '',
        updated_at: '',
      },
    ];

    const summary = await syncReminderSchedules(reminders);
    expect(summary.scheduledCount).toBe(1);
    expect(summary.schedulerWarning).toBeUndefined();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    const testRes = await sendTestNotification();
    expect(testRes.sent).toBe(true);
  });

  test('sendTestNotification schedules delivery when granted and explains failure when denied', async () => {
    const ok = await sendTestNotification();
    expect(ok.sent).toBe(true);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });

    const blocked = await sendTestNotification();
    expect(blocked.sent).toBe(false);
    expect(blocked.reason).toContain('disabled in Android system settings');
  });

  test('persists 12h and 24h time format preference and formats times consistently', async () => {
    await saveTimeFormatPreference('12h');
    await expect(loadTimeFormatPreference()).resolves.toBe('12h');

    useUiStore.getState().setTimeFormatPreference('24h');
    await expect(loadTimeFormatPreference()).resolves.toBe('24h');
    await useUiStore.getState().hydrateDevicePreferences();
    expect(useUiStore.getState().timeFormatPreference).toBe('24h');

    expect(formatClockTime('18:05', '12h')).toBe('6:05 PM');
    expect(formatClockTime('00:05', '12h')).toBe('12:05 AM');
    expect(formatClockTime('18:05', '24h')).toBe('18:05');

    const localSample = new Date(2026, 11, 5, 18, 30, 0).toISOString();
    expect(formatTimeOfDay(localSample, '12h')).toBe('6:30 PM');
    expect(formatTimeOfDay(localSample, '24h')).toBe('18:30');
  });

  test('computes dynamic IANA timezone summary with UTC offset and formats personalized greetings safely', () => {
    const tz = getDeviceTimezoneSummary(new Date('2026-12-05T09:00:00Z'));
    expect(tz.timezone.length).toBeGreaterThan(0);
    expect(tz.formatted).toMatch(/^.+ \(UTC[+-]\d{2}:\d{2}\)$/);

    const morning = new Date(2026, 11, 5, 9, 0, 0);
    const afternoon = new Date(2026, 11, 5, 14, 0, 0);
    const evening = new Date(2026, 11, 5, 19, 0, 0);

    expect(formatPersonalizedGreeting('Rakib Hasan', morning)).toBe('Good morning, Rakib');
    expect(formatPersonalizedGreeting('Rakib', afternoon)).toBe('Good afternoon, Rakib');
    expect(formatPersonalizedGreeting('Rakib', evening)).toBe('Good evening, Rakib');
    expect(formatPersonalizedGreeting('rakib@example.com', afternoon)).toBe('Good afternoon');
    expect(formatPersonalizedGreeting('Morrow User', afternoon)).toBe('Good afternoon');
    expect(formatPersonalizedGreeting('user_12345', afternoon)).toBe('Good afternoon');
    expect(formatPersonalizedGreeting(null, afternoon)).toBe('Good afternoon');
  });
});
