import {
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  useFonts,
} from '@expo-google-fonts/geist';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '@/design-system/components/Feedback';
import { ThemeProvider, useTheme } from '@/design-system/theme/ThemeProvider';
import { CaptureSheet } from '@/features/capture/CaptureSheet';
import { AuthAndSyncProvider } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { AppErrorBoundary } from '@/shared/components/AppErrorBoundary';
import { useReducedMotionPreference } from '@/shared/hooks/useReducedMotionPreference';

function RootStackShell() {
  const { isDark, colors } = useTheme();
  const reducedMotion = useReducedMotionPreference();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: reducedMotion ? 'none' : 'fade_from_bottom',
        }}
      />
      <CaptureSheet />
      <ToastHost />
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 30,
            retry: 1,
          },
        },
      })
  );

  const [fontsLoaded] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
  });

  const themePreference = useUiStore((s) => s.themePreference);
  const setThemePreference = useUiStore((s) => s.setThemePreference);
  const hydrateDevicePreferences = useUiStore((s) => s.hydrateDevicePreferences);
  const showToast = useUiStore((s) => s.showToast);

  useEffect(() => {
    void hydrateDevicePreferences();
  }, [hydrateDevicePreferences]);

  useEffect(() => {
    if (typeof Notifications.addNotificationReceivedListener !== 'function') return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const title = notification.request.content.title;
      const body = notification.request.content.body;
      const summary = title || body;
      if (summary) {
        showToast({ message: summary, tone: 'default' });
      }
    });
    return () => sub.remove();
  }, [showToast]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <AppErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AuthAndSyncProvider>
              <ThemeProvider
                preference={themePreference}
                onChangePreference={setThemePreference}
              >
                <RootStackShell />
              </ThemeProvider>
            </AuthAndSyncProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}
