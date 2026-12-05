import NetInfo from '@react-native-community/netinfo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Profile } from '@/domain/entities';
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

  const refreshSession = useCallback(async () => {
    const restored = await authService.restoreSession();
    setUser(restored);
    setIsReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    void authService.restoreSession().then((restored) => {
      if (!active) return;
      setUser(restored);
      setIsReady(true);
    });
    const supabase = getSupabaseClient();
    if (!supabase) return () => { active = false; };
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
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

  const triggerSync = useCallback(async (): Promise<SyncRunResult | null> => {
    if (!user?.id) return null;
    setSyncStatus('syncing');
    const result = await syncEngine.syncNow(user.id);
    const conflicts = await searchAndSyncRepository.listConflicts(user.id);
    setPendingOutboxCount(result.pendingCount);
    setConflictCount(conflicts.length);

    if (conflicts.length > 0) {
      setSyncStatus('conflict');
    } else if (result.status === 'offline' || result.status === 'error') {
      setSyncStatus('offline');
    } else if (result.status === 'local_only' || user.mode === 'local') {
      setSyncStatus('local_only');
    } else {
      setSyncStatus('synced');
    }

    if (result.pulledCount > 0) {
      queryClient.invalidateQueries();
    }
    return result;
  }, [user, queryClient]);

  useEffect(() => {
    if (!user?.id) return;
    const t = setTimeout(() => {
      void triggerSync();
    }, 0);

    const unsubNet = NetInfo.addEventListener((state) => {
      if (state.isConnected) {
        void triggerSync();
      } else {
        setSyncStatus('offline');
      }
    });

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void triggerSync();
      }
    });

    return () => {
      clearTimeout(t);
      unsubNet();
      appSub.remove();
    };
  }, [user?.id, triggerSync]);

  const signOut = useCallback(async () => {
    await authService.signOut();
    setUser(null);
    useUiStore.getState().resetOnSignOut();
    queryClient.clear();
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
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
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
