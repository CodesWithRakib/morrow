import * as Notifications from 'expo-notifications';
import type { ReminderPreference } from '@/domain/entities';
import {
  isTimeWithinQuietHours,
  syncReminderSchedules,
} from '@/infrastructure/notifications/notificationScheduler';

describe('Notification Scheduling & Quiet Hours', () => {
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

    await syncReminderSchedules(reminders);

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });
});
