import NetInfo from '@react-native-community/netinfo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Profile, SyncEntityType } from '@/domain/entities';
import { useUiStore } from '@/features/shared/uiStore';
import { authService, type AuthSessionUser } from '@/infrastructure/auth/authSession';
import { searchAndSyncRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { getSupabaseClient } from '@/infrastructure/supabase/client';
import { syncEngine, type SyncRunResult } from '@/infrastructure/sync/syncEngine';

interface AuthContextValue {
  isReady: boolean;
  user: AuthSessionUser | null;
  profile: Profile | null;
  profileLoading: boolean;
  syncStatus: 'synced' | 'syncing' | 'offline' | 'local_only' | 'conflict';
  pendingOutboxCount: number;
  conflictCount: number;
  refreshSession: () => Promise<void>;
  triggerSync: () => Promise<SyncRunResult | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  isReady: false,
  user: null,
  profile: null,
  profileLoading: false,
  syncStatus: 'local_only',
  pendingOutboxCount: 0,
  conflictCount: 0,
  refreshSession: async () => undefined,
  triggerSync: async () => null,
  signOut: async () => undefined,
});

function isSameAuthUser(a: AuthSessionUser | null, b: AuthSessionUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.displayName === b.displayName &&
    a.mode === b.mode
  );
}

const SYNC_COOLDOWN_MS = 1500;

export function AuthAndSyncProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const setThemePreference = useUiStore((s) => s.setThemePreference);
  const [isReady, setIsReady] = useState(false);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<
    'synced' | 'syncing' | 'offline' | 'local_only' | 'conflict'
  >('local_only');
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);

  const mountedRef = useRef(true);
  const lastSyncAttemptAtRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const restored = await authService.restoreSession();
    if (!mountedRef.current) return;
    setUser((prev) => (isSameAuthUser(prev, restored) ? prev : restored));
    setIsReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    void authService.restoreSession().then((restored) => {
      if (!active || !mountedRef.current) return;
      setUser((prev) => (isSameAuthUser(prev, restored) ? prev : restored));
      setIsReady(true);
    });
    const supabase = getSupabaseClient();
    if (!supabase) return () => { active = false; };
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        return;
      }
      void refreshSession();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshSession]);

  const profileQuery = useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => profileRepository.getById(user!.id),
  });

  useEffect(() => {
    if (profileQuery.data?.theme_preference) {
      setThemePreference(profileQuery.data.theme_preference);
    }
  }, [profileQuery.data?.theme_preference, setThemePreference]);

  const invalidateForEntities = useCallback(
    (entities: SyncEntityType[] | undefined, targetUserId: string) => {
      if (!entities || entities.length === 0) return;
      const set = new Set(entities);
      if (set.has('profiles')) {
        void queryClient.invalidateQueries({ queryKey: ['profile', targetUserId] });
      }
      if (set.has('projects')) {
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
      }
      if (set.has('activities') || set.has('time_sessions')) {
        void queryClient.invalidateQueries({ queryKey: ['activities'] });
        void queryClient.invalidateQueries({ queryKey: ['today'] });
        void queryClient.invalidateQueries({ queryKey: ['activeTimer'] });
        void queryClient.invalidateQueries({ queryKey: ['calendarCounts'] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
      }
      if (set.has('daily_notes')) {
        void queryClient.invalidateQueries({ queryKey: ['dailyNote'] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
      }
      if (set.has('saved_reports')) {
        void queryClient.invalidateQueries({ queryKey: ['savedReports'] });
      }
      if (set.has('reminders')) {
        void queryClient.invalidateQueries({ queryKey: ['reminders'] });
      }
      if (
        set.has('projects') ||
        set.has('activities') ||
        set.has('daily_notes') ||
        set.has('saved_reports')
      ) {
        void queryClient.invalidateQueries({ queryKey: ['globalSearch'] });
      }
      void queryClient.invalidateQueries({ queryKey: ['syncConflicts', targetUserId] });
    },
    [queryClient]
  );

  const userId = user?.id;
  const userMode = user?.mode;

  useEffect(() => {
    activeUserIdRef.current = userId ?? null;
  }, [userId]);

  const triggerSync = useCallback(async (): Promise<SyncRunResult | null> => {
    if (!userId) return null;
    lastSyncAttemptAtRef.current = Date.now();
    setSyncStatus('syncing');
    const result = await syncEngine.syncNow(userId);
    const conflicts = await searchAndSyncRepository.listConflicts(userId);
    if (!mountedRef.current || activeUserIdRef.current !== userId) return result;

    setPendingOutboxCount(result.pendingCount);
    setConflictCount(conflicts.length);

    if (conflicts.length > 0) {
      setSyncStatus('conflict');
    } else if (result.status === 'offline' || result.status === 'error') {
      setSyncStatus('offline');
    } else if (result.status === 'local_only' || userMode === 'local') {
      setSyncStatus('local_only');
    } else {
      setSyncStatus('synced');
    }

    if (result.pulledCount > 0 || result.conflictCount > 0) {
      invalidateForEntities(result.changedEntities, userId);
    }
    return result;
  }, [userId, userMode, invalidateForEntities]);

  useEffect(() => {
    if (!userId) return;
    let prevConnected: boolean | null = null;

    const initialTimer = setTimeout(() => {
      void triggerSync();
    }, 0);

    const unsubNet = NetInfo.addEventListener((state) => {
      const connected = Boolean(state.isConnected);
      const transitionedToOnline = prevConnected === false && connected;
      prevConnected = connected;

      if (!connected) {
        setSyncStatus('offline');
        return;
      }
      const elapsedSinceLast = Date.now() - lastSyncAttemptAtRef.current;
      if (transitionedToOnline || elapsedSinceLast > SYNC_COOLDOWN_MS) {
        void triggerSync();
      }
    });

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && Date.now() - lastSyncAttemptAtRef.current > SYNC_COOLDOWN_MS) {
        void triggerSync();
      }
    });

    return () => {
      clearTimeout(initialTimer);
      unsubNet();
      appSub.remove();
    };
  }, [userId, triggerSync]);

  const signOut = useCallback(async () => {
    await authService.signOut();
    if (!mountedRef.current) return;
    setUser(null);
    setPendingOutboxCount(0);
    setConflictCount(0);
    setSyncStatus('local_only');
    useUiStore.getState().resetOnSignOut();
    queryClient.clear();
  }, [queryClient]);

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      isReady,
      user,
      profile: profileQuery.data ?? null,
      profileLoading: Boolean(user?.id) && profileQuery.isLoading,
      syncStatus,
      pendingOutboxCount,
      conflictCount,
      refreshSession,
      triggerSync,
      signOut,
    }),
    [
      isReady,
      user,
      profileQuery.data,
      profileQuery.isLoading,
      syncStatus,
      pendingOutboxCount,
      conflictCount,
      refreshSession,
      triggerSync,
      signOut,
    ]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
