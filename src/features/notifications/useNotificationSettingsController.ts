import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { ReminderPreference, ReminderType } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import {
  getNotificationPermissionStatus,
  getScheduledNotificationsCount,
  requestNotificationPermissionContextually,
  sendTestNotification,
  syncReminderSchedules,
  type TestNotificationResult,
} from '@/infrastructure/notifications/notificationScheduler';
import { reminderRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { getDeviceTimezoneSummary } from '@/shared/utils/dates';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined';

export type ReminderPatch = Partial<
  Pick<
    ReminderPreference,
    'enabled' | 'local_time' | 'quiet_hours_enabled' | 'quiet_start' | 'quiet_end'
  >
>;

export type QuietHoursPatch = Partial<
  Pick<ReminderPreference, 'quiet_hours_enabled' | 'quiet_start' | 'quiet_end'>
>;

function applyOptimisticSinglePatch(
  list: ReminderPreference[],
  userId: string,
  type: ReminderType,
  patch: ReminderPatch
): ReminderPreference[] {
  const now = new Date().toISOString();
  const existing = list.find((item) => item.type === type);
  if (existing) {
    return list.map((item) =>
      item.type === type ? { ...item, ...patch, updated_at: now } : item
    );
  }
  const created: ReminderPreference = {
    id: `optimistic-${type}`,
    user_id: userId,
    type,
    enabled: patch.enabled ?? false,
    local_time: patch.local_time ?? (type === 'daily_log' ? '18:00' : '20:00'),
    quiet_hours_enabled: patch.quiet_hours_enabled ?? false,
    quiet_start: patch.quiet_start ?? '22:00',
    quiet_end: patch.quiet_end ?? '08:00',
    version: 1,
    created_at: now,
    updated_at: now,
  };
  return [...list, created].sort((a, b) => a.type.localeCompare(b.type));
}

function applyOptimisticQuietHoursPatch(
  list: ReminderPreference[],
  userId: string,
  patch: QuietHoursPatch
): ReminderPreference[] {
  let next = applyOptimisticSinglePatch(list, userId, 'daily_log', patch);
  next = applyOptimisticSinglePatch(next, userId, 'pending_work', patch);
  return next;
}

const SYNC_DEBOUNCE_MS = 900;

export function useNotificationSettingsController() {
  const queryClient = useQueryClient();
  const { user, profile, triggerSync } = useAuth();
  const showToast = useUiStore((s) => s.showToast);

  const userId = user?.id;
  const queryKey = useMemo(() => ['reminders', userId] as const, [userId]);

  const [permStatus, setPermStatus] = useState<NotificationPermissionState>('undetermined');
  const [timezoneSummary, setTimezoneSummary] = useState(() => getDeviceTimezoneSummary());
  const [scheduledCount, setScheduledCount] = useState(0);
  const [sendingTest, setSendingTest] = useState(false);
  const [persistError, setPersistError] = useState<string | null>(null);

  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const latestSeqRef = useRef(0);
  const lastPersistedRef = useRef<ReminderPreference[]>([]);
  const mountedRef = useRef(true);
  const lastSyncedTzRef = useRef<string | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileTimezone = profile?.timezone;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const scheduleCloudSyncDebounced = useCallback(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      if (mountedRef.current) {
        void triggerSync();
      }
    }, SYNC_DEBOUNCE_MS);
  }, [triggerSync]);

  const remindersQuery = useQuery({
    queryKey,
    enabled: Boolean(userId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const list = await reminderRepository.list(userId!);
      // Only set confirmed baseline from actual DB query (never from optimistic cache renders)
      lastPersistedRef.current = list;
      return list;
    },
  });

  const refreshSystemState = useCallback(async () => {
    const nextTz = getDeviceTimezoneSummary();
    const [nextPerm, count] = await Promise.all([
      getNotificationPermissionStatus(),
      getScheduledNotificationsCount(),
    ]);
    if (!mountedRef.current) return;

    setPermStatus((prev) => (prev === nextPerm ? prev : nextPerm));
    setScheduledCount((prev) => (prev === count ? prev : count));
    setTimezoneSummary((prev) => (prev.formatted === nextTz.formatted ? prev : nextTz));

    if (
      userId &&
      profileTimezone &&
      profileTimezone !== nextTz.timezone &&
      lastSyncedTzRef.current !== nextTz.timezone
    ) {
      lastSyncedTzRef.current = nextTz.timezone;
      try {
        await profileRepository.updateProfile(userId, { timezone: nextTz.timezone });
        void queryClient.invalidateQueries({ queryKey: ['profile', userId] });
      } catch {
        // Non-fatal: timezone UI still displays accurate live OS timezone.
      }
      const currentList = queryClient.getQueryData<ReminderPreference[]>(queryKey) ?? [];
      if (currentList.some((r) => r.enabled)) {
        const res = await syncReminderSchedules(currentList).catch(() => null);
        if (mountedRef.current && res) {
          setScheduledCount((prev) =>
            prev === res.scheduledCount ? prev : res.scheduledCount
          );
        }
      }
    }
  }, [profileTimezone, queryClient, queryKey, userId]);

  useEffect(() => {
    void refreshSystemState();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void refreshSystemState();
      }
    });
    return () => sub.remove();
  }, [refreshSystemState]);

  const reminders = useMemo(() => remindersQuery.data ?? [], [remindersQuery.data]);
  const dailyLog = useMemo(
    () => reminders.find((r) => r.type === 'daily_log'),
    [reminders]
  );
  const pendingWork = useMemo(
    () => reminders.find((r) => r.type === 'pending_work'),
    [reminders]
  );

  const enqueueMutation = useCallback(
    (
      optimisticTransform: (cur: ReminderPreference[]) => ReminderPreference[],
      persistWork: () => Promise<ReminderPreference[]>
    ) => {
      if (!userId) return Promise.resolve();
      setPersistError(null);

      const seq = latestSeqRef.current + 1;
      latestSeqRef.current = seq;

      // Apply synchronously on touch so switches and chips respond immediately without flicker.
      queryClient.setQueryData<ReminderPreference[]>(queryKey, (old = []) =>
        optimisticTransform(old)
      );

      const run = mutationQueueRef.current.then(async () => {
        let persistedList: ReminderPreference[];
        try {
          persistedList = await persistWork();
          lastPersistedRef.current = persistedList;
        } catch (e) {
          const errMsg =
            e instanceof Error ? e.message : 'Unable to save reminder settings.';
          if (seq === latestSeqRef.current) {
            queryClient.setQueryData(queryKey, lastPersistedRef.current);
            if (mountedRef.current) {
              setPersistError(errMsg);
            }
            showToast({ message: errMsg, tone: 'danger' });
          }
          return;
        }

        if (seq === latestSeqRef.current) {
          queryClient.setQueryData(queryKey, persistedList);
          scheduleCloudSyncDebounced();

          const scheduleSummary = await syncReminderSchedules(persistedList);
          if (mountedRef.current) {
            setScheduledCount((prev) =>
              prev === scheduleSummary.scheduledCount ? prev : scheduleSummary.scheduledCount
            );
            if (scheduleSummary.schedulerWarning) {
              showToast({
                message: `Saved preference. ${scheduleSummary.schedulerWarning}`,
                tone: 'warning',
              });
            }
          }
        }
      });

      mutationQueueRef.current = run.catch(() => undefined);
      return run;
    },
    [queryClient, queryKey, scheduleCloudSyncDebounced, showToast, userId]
  );

  const ensurePermissionForEnable = useCallback(async (): Promise<boolean> => {
    const liveStatus = await getNotificationPermissionStatus();
    if (mountedRef.current) {
      setPermStatus(liveStatus);
    }
    if (liveStatus === 'denied') {
      showToast({
        message: 'Enable notifications in Android system settings first.',
        tone: 'warning',
      });
      return false;
    }
    if (liveStatus === 'undetermined') {
      const next = await requestNotificationPermissionContextually();
      if (mountedRef.current) {
        setPermStatus(next);
      }
      if (next === 'denied') {
        showToast({
          message: 'Permission declined. You can enable it anytime in Android settings.',
          tone: 'default',
        });
        return false;
      }
    }
    return true;
  }, [showToast]);

  const updateReminder = useCallback(
    async (type: ReminderType, patch: ReminderPatch) => {
      if (!userId) return;

      if (patch.enabled === true && permStatus !== 'granted') {
        const allowed = await ensurePermissionForEnable();
        if (!allowed) {
          return;
        }
      }

      await enqueueMutation(
        (cur) => applyOptimisticSinglePatch(cur, userId, type, patch),
        async () => {
          await reminderRepository.upsert(userId, type, patch);
          return reminderRepository.list(userId);
        }
      );
    },
    [enqueueMutation, ensurePermissionForEnable, permStatus, userId]
  );

  const updateQuietHours = useCallback(
    async (patch: QuietHoursPatch) => {
      if (!userId) return;
      await enqueueMutation(
        (cur) => applyOptimisticQuietHoursPatch(cur, userId, patch),
        () => reminderRepository.upsertQuietHoursAll(userId, patch)
      );
    },
    [enqueueMutation, userId]
  );

  const handleSendTestNotification = useCallback(async (): Promise<TestNotificationResult> => {
    setSendingTest(true);
    try {
      const res = await sendTestNotification();
      await refreshSystemState();
      if (res.sent) {
        showToast({
          message: 'Test notification sent — check your Android notification tray.',
          tone: 'success',
        });
      } else {
        showToast({
          message: res.reason ?? 'Could not send test notification.',
          tone: 'warning',
        });
      }
      return res;
    } finally {
      if (mountedRef.current) {
        setSendingTest(false);
      }
    }
  }, [refreshSystemState, showToast]);

  return {
    remindersQuery,
    dailyLog,
    pendingWork,
    permStatus,
    timezoneSummary,
    scheduledCount,
    sendingTest,
    persistError,
    updateReminder,
    updateQuietHours,
    handleSendTestNotification,
    refreshSystemState,
  };
}
