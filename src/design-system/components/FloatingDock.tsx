import * as Haptics from 'expo-haptics';
import {
  BarChart2,
  BookOpen,
  FolderKanban,
  Plus,
  Sun,
} from 'lucide-react-native';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';

export type PrimaryTabKey = 'today' | 'journal' | 'reports' | 'projects';

export const FLOATING_DOCK_BAR_HEIGHT = 64;

export function getDockFooterPaddingBottom(bottomInset: number): number {
  return bottomInset > 0 ? bottomInset + 4 : SPACING.sm;
}

export interface FloatingDockProps {
  activeTab: PrimaryTabKey;
  onSelectTab: (tab: PrimaryTabKey) => void;
  onPressCapture: () => void;
  topSlot?: React.ReactNode;
}

function TabItem({
  label,
  active,
  icon,
  onPress,
}: {
  label: string;
  active: boolean;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={() => {
        if (!active && Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        }
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.tabItem,
        { opacity: pressed ? 0.65 : active ? 1 : 0.72 },
      ]}
    >
      {icon}
      <Text
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
        style={[
          TYPOGRAPHY.micro,
          {
            color: active ? colors.foreground : colors.muted,
            fontWeight: active ? '700' : '500',
          },
        ]}
      >
        {label}
      </Text>
      <View
        style={[
          styles.activeBar,
          { backgroundColor: active ? colors.primaryOlive : 'transparent' },
        ]}
      />
    </Pressable>
  );
}

export function FloatingDock({
  activeTab,
  onSelectTab,
  onPressCapture,
  topSlot,
}: FloatingDockProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const handleCapture = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    }
    onPressCapture();
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.canvas,
          paddingBottom: getDockFooterPaddingBottom(insets.bottom),
        },
      ]}
    >
      {topSlot}
      <View
        style={[
          styles.dock,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <TabItem
          label="Today"
          active={activeTab === 'today'}
          onPress={() => onSelectTab('today')}
          icon={
            <Sun
              size={20}
              strokeWidth={activeTab === 'today' ? 2.4 : 1.65}
              color={activeTab === 'today' ? colors.foreground : colors.muted}
            />
          }
        />
        <TabItem
          label="Journal"
          active={activeTab === 'journal'}
          onPress={() => onSelectTab('journal')}
          icon={
            <BookOpen
              size={20}
              strokeWidth={activeTab === 'journal' ? 2.4 : 1.65}
              color={activeTab === 'journal' ? colors.foreground : colors.muted}
            />
          }
        />

        <Pressable
          onPress={handleCapture}
          accessibilityRole="button"
          accessibilityLabel="Capture a work moment"
          style={({ pressed }) => [
            styles.captureBtn,
            {
              backgroundColor: colors.captureButton,
              borderColor: colors.border,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            },
          ]}
        >
          <Plus size={24} color={colors.captureIcon} strokeWidth={2.4} />
        </Pressable>

        <TabItem
          label="Reports"
          active={activeTab === 'reports'}
          onPress={() => onSelectTab('reports')}
          icon={
            <BarChart2
              size={20}
              strokeWidth={activeTab === 'reports' ? 2.4 : 1.65}
              color={activeTab === 'reports' ? colors.foreground : colors.muted}
            />
          }
        />
        <TabItem
          label="Projects"
          active={activeTab === 'projects'}
          onPress={() => onSelectTab('projects')}
          icon={
            <FolderKanban
              size={20}
              strokeWidth={activeTab === 'projects' ? 2.4 : 1.65}
              color={activeTab === 'projects' ? colors.foreground : colors.muted}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: SPACING.base,
    paddingTop: SPACING.xs,
  },
  dock: {
    width: '100%',
    maxWidth: 460,
    minHeight: FLOATING_DOCK_BAR_HEIGHT,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    minHeight: TOUCH_TARGET.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  activeBar: {
    width: 18,
    height: 3,
    borderRadius: 2,
    marginTop: 1,
  },
  captureBtn: {
    width: 52,
    height: 52,
    borderRadius: RADII.circle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: SPACING.xs,
  },
});
