import { Tabs, usePathname, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { FloatingDock, type PrimaryTabKey } from '@/design-system/components/FloatingDock';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { useUiStore } from '@/features/shared/uiStore';
import { MiniTimerBar } from '@/features/timer/ActiveTimerTicker';

const ROUTE_TO_TAB: Record<string, PrimaryTabKey> = {
  '/today': 'today',
  '/journal': 'journal',
  '/reports': 'reports',
  '/projects': 'projects',
};

export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { colors } = useTheme();
  const openCaptureSheet = useUiStore((s) => s.openCaptureSheet);
  const captureSheetOpen = useUiStore((s) => s.captureSheetOpen);
  const closeCaptureSheet = useUiStore((s) => s.closeCaptureSheet);

  const activeTab: PrimaryTabKey = ROUTE_TO_TAB[pathname] ?? 'today';

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (captureSheetOpen) {
        closeCaptureSheet();
        return true;
      }
      if (activeTab !== 'today') {
        router.replace('/(tabs)/today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab, captureSheetOpen, closeCaptureSheet, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ flex: 1 }}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarStyle: { display: 'none' },
            sceneStyle: { backgroundColor: colors.canvas },
          }}
        >
          <Tabs.Screen name="today" options={{ title: 'Today' }} />
          <Tabs.Screen name="journal" options={{ title: 'Journal' }} />
          <Tabs.Screen name="reports" options={{ title: 'Reports' }} />
          <Tabs.Screen name="projects" options={{ title: 'Projects' }} />
        </Tabs>
      </View>

      <FloatingDock
        activeTab={activeTab}
        topSlot={activeTab !== 'today' ? <MiniTimerBar /> : null}
        onSelectTab={(tab) => {
          if (tab === activeTab) {
            router.replace(`/(tabs)/${tab}`);
          } else {
            router.navigate(`/(tabs)/${tab}`);
          }
        }}
        onPressCapture={() => openCaptureSheet('quick_note')}
      />
    </View>
  );
}
