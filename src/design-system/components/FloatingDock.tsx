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
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      {icon}
      <Text
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
        style={[
          TYPOGRAPHY.micro,
          {
            color: active ? colors.primaryOlive : colors.muted,
            fontWeight: active ? '600' : '500',
          },
        ]}
      >
        {label}
      </Text>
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
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { paddingBottom: Math.max(insets.bottom, SPACING.sm) },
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
              color={activeTab === 'today' ? colors.primaryOlive : colors.muted}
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
              color={activeTab === 'journal' ? colors.primaryOlive : colors.muted}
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
              color={activeTab === 'reports' ? colors.primaryOlive : colors.muted}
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
              color={activeTab === 'projects' ? colors.primaryOlive : colors.muted}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: SPACING.base,
  },
  dock: {
    width: '100%',
    maxWidth: 460,
    minHeight: 64,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    elevation: 6,
    shadowColor: '#191A17',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  tabItem: {
    flex: 1,
    minHeight: TOUCH_TARGET.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  captureBtn: {
    width: 54,
    height: 54,
    borderRadius: RADII.circle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: SPACING.xs,
  },
});
