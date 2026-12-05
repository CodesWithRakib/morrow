import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import React from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@/design-system/theme/ThemeProvider';
import type { ReminderPreference } from '@/domain/entities';
import * as notificationScheduler from '@/infrastructure/notifications/notificationScheduler';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { useUiStore } from '@/features/shared/uiStore';
import NotificationPreferencesScreen from '../../../app/settings/notifications';

const mockTriggerSync = jest.fn().mockResolvedValue(null);
const mockAuthState = {
  user: { id: 'user-1', email: 'rakib@example.com', displayName: 'Rakib', mode: 'supabase' as const },
  profile: { id: 'user-1', timezone: 'Asia/Dhaka' },
  triggerSync: mockTriggerSync,
};

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/features/shared/useAuthAndSync', () => ({
  useAuth: () => mockAuthState,
}));

function makeReminder(overrides: Partial<ReminderPreference> = {}): ReminderPreference {
  return {
    id: 'rem-daily',
    user_id: 'user-1',
    type: 'daily_log',
    enabled: false,
    local_time: '18:00',
    quiet_hours_enabled: false,
    quiet_start: '22:00',
    quiet_end: '08:00',
    version: 1,
    created_at: '2026-12-05T00:00:00.000Z',
    updated_at: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

const activeClients: QueryClient[] = [];

function renderNotificationsScreen() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  activeClients.push(client);

  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 393, height: 852 },
        insets: { top: 24, left: 0, right: 0, bottom: 16 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider preference="light" onChangePreference={() => undefined}>
          <NotificationPreferencesScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

describe('NotificationPreferencesScreen — Switch Stability, Scheduling & Time Format', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUiStore.setState({ toasts: [], timeFormatPreference: 'system' });
  });

  afterEach(() => {
    while (activeClients.length > 0) {
      activeClients.pop()?.clear();
    }
    jest.restoreAllMocks();
  });

  test('switch turns ON immediately without ON -> OFF -> ON flicker during delayed persistence', async () => {
    let dbState: ReminderPreference[] = [makeReminder({ enabled: false })];
    jest.spyOn(reminderRepository, 'list').mockImplementation(async () => dbState);

    let resolveUpsert!: (value: ReminderPreference) => void;
    jest.spyOn(reminderRepository, 'upsert').mockImplementation(
      () =>
        new Promise<ReminderPreference>((resolve) => {
          resolveUpsert = resolve;
        })
    );

    const { getByLabelText } = await renderNotificationsScreen();
    await waitFor(() => {
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);
      expect(Notifications.getPermissionsAsync).toHaveBeenCalled();
    });

    await fireEvent(getByLabelText('Toggle daily work reminder'), 'valueChange', true);

    // Immediately true before SQLite upsert promise resolves (no revert to false!)
    expect(getByLabelText('Toggle daily work reminder').props.value).toBe(true);

    dbState = [makeReminder({ enabled: true, version: 2 })];
    await act(async () => {
      resolveUpsert(dbState[0]!);
    });

    await waitFor(() => {
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(true);
    });
  });

  test('rapid toggling serializes persistence and avoids redundant intermediate notification reschedules', async () => {
    let dbState: ReminderPreference[] = [makeReminder({ enabled: false })];
    jest.spyOn(reminderRepository, 'list').mockImplementation(async () => dbState);

    let callCount = 0;
    let resolveFirst!: (val: ReminderPreference) => void;
    jest.spyOn(reminderRepository, 'upsert').mockImplementation(async (_u, _t, patch) => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise<ReminderPreference>((resolve) => {
          resolveFirst = resolve;
        });
      }
      const next = makeReminder({ enabled: Boolean(patch.enabled), version: callCount + 1 });
      dbState = [next];
      return next;
    });

    const syncSpy = jest.spyOn(notificationScheduler, 'syncReminderSchedules');

    const { getByLabelText } = await renderNotificationsScreen();
    await waitFor(() => {
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);
      expect(Notifications.getPermissionsAsync).toHaveBeenCalled();
    });

    await fireEvent(getByLabelText('Toggle daily work reminder'), 'valueChange', true);
    await fireEvent(getByLabelText('Toggle daily work reminder'), 'valueChange', false);

    expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);

    await act(async () => {
      const firstRow = makeReminder({ enabled: true, version: 2 });
      dbState = [firstRow];
      resolveFirst(firstRow);
    });

    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledTimes(1);
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);
    });
    syncSpy.mockRestore();
  });

  test('rolls back to actual persisted state and displays error when persistence fails', async () => {
    const initial = [makeReminder({ enabled: false })];
    jest.spyOn(reminderRepository, 'list').mockResolvedValue(initial);
    jest
      .spyOn(reminderRepository, 'upsert')
      .mockRejectedValue(new Error('SQLite disk write failed'));

    const { getByLabelText, getByText } = await renderNotificationsScreen();
    await waitFor(() => {
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);
      expect(Notifications.getPermissionsAsync).toHaveBeenCalled();
    });

    await fireEvent(getByLabelText('Toggle daily work reminder'), 'valueChange', true);

    await waitFor(() => {
      expect(getByLabelText('Toggle daily work reminder').props.value).toBe(false);
      expect(getByText('SQLite disk write failed')).toBeTruthy();
    });
  });

  test('refreshes system status on AppState resume, follows 12h/24h format preference, and sends test notifications', async () => {
    let listener: ((state: string) => void) | undefined;
    const addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_evt, cb) => {
        listener = cb as (state: string) => void;
        return { remove: jest.fn() } as never;
      });

    jest.spyOn(reminderRepository, 'list').mockResolvedValue([makeReminder({ enabled: true })]);

    const { getByText } = await renderNotificationsScreen();
    await waitFor(() => {
      expect(getByText('Android notification tray')).toBeTruthy();
    });

    await act(async () => {
      useUiStore.getState().setTimeFormatPreference('12h');
    });
    expect(getByText('9:30 AM')).toBeTruthy();
    expect(getByText('6:00 PM')).toBeTruthy();

    await act(async () => {
      useUiStore.getState().setTimeFormatPreference('24h');
    });
    expect(getByText('09:30')).toBeTruthy();
    expect(getByText('18:00')).toBeTruthy();

    await fireEvent.press(getByText('Send test notification'));
    await waitFor(() => {
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();
    });

    await act(async () => {
      listener?.('active');
    });
    expect(Notifications.getPermissionsAsync).toHaveBeenCalled();

    addListenerSpy.mockRestore();
  });
});
