import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Check, Moon, Smartphone, Sun } from 'lucide-react-native';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { DARK_COLORS, LIGHT_COLORS } from '@/design-system/tokens/colors';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ThemePreference } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';

const OPTIONS: {
  key: ThemePreference;
  label: string;
  description: string;
  icon: (color: string) => React.ReactNode;
}[] = [
  {
    key: 'system',
    label: 'System default',
    description: 'Automatically match your Android display setting',
    icon: (c) => <Smartphone size={20} color={c} />,
  },
  {
    key: 'light',
    label: 'Light',
    description: 'Warm stone canvas (#F5F4EF) and olive ink',
    icon: (c) => <Sun size={20} color={c} />,
  },
  {
    key: 'dark',
    label: 'Dark',
    description: 'Deep charcoal surface (#191A17) with sage accents',
    icon: (c) => <Moon size={20} color={c} />,
  },
];

export default function AppearanceScreen() {
  const queryClient = useQueryClient();
  const { colors, isDark, preference, setPreference } = useTheme();
  const { user, triggerSync } = useAuth();
  const setStoreTheme = useUiStore((s) => s.setThemePreference);
  const showToast = useUiStore((s) => s.showToast);

  const previewPalette = isDark ? DARK_COLORS : LIGHT_COLORS;

  const selectTheme = async (next: ThemePreference) => {
    setPreference(next);
    setStoreTheme(next);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    if (user) {
      try {
        await profileRepository.updateProfile(user.id, { theme_preference: next });
        void queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
        void triggerSync();
      } catch (e) {
        showToast({
          message: e instanceof Error ? e.message : 'Unable to persist theme preference.',
          tone: 'danger',
        });
      }
    }
  };

  return (
    <ScreenContainer>
      <ScreenHeader title="Appearance" />

      <View style={styles.content}>
        <EditorialTitle
          title="Theme & Contrast"
          subtitle="Changes apply immediately across every Morrow screen."
        />

        {/* Live Preview */}
        <View
          style={[
            styles.previewShell,
            {
              backgroundColor: previewPalette.canvas,
              borderColor: previewPalette.border,
            },
          ]}
        >
          <Text style={[TYPOGRAPHY.label, { color: previewPalette.muted }]}>
            LIVE PREVIEW
          </Text>
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: previewPalette.surface,
                borderColor: previewPalette.border,
              },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.body, { color: previewPalette.foreground, fontWeight: '600' }]}>
                Shipped offline sync worker
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: previewPalette.muted }]}>
                Morrow Mobile · 1h 20m
              </Text>
            </View>
            <View
              style={[
                styles.previewDot,
                { backgroundColor: previewPalette.primaryOlive },
              ]}
            />
          </View>
        </View>

        {/* Radio Options */}
        <View accessibilityRole="radiogroup" style={{ gap: SPACING.sm }}>
          {OPTIONS.map((opt) => {
            const selected = preference === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => selectTheme(opt.key)}
                accessibilityRole="radio"
                accessibilityLabel={`${opt.label}. ${opt.description}`}
                accessibilityState={{ selected }}
                style={[
                  styles.optionRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: selected ? colors.primaryOlive : colors.border,
                    borderWidth: selected ? 1.5 : 1,
                  },
                ]}
              >
                {opt.icon(selected ? colors.primaryOlive : colors.muted)}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                    {opt.label}
                  </Text>
                  <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                    {opt.description}
                  </Text>
                </View>
                {selected ? <Check size={18} color={colors.primaryOlive} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.lg },
  previewShell: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  previewCard: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  previewDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  optionRow: {
    minHeight: TOUCH_TARGET.minHeight + 16,
    borderRadius: RADII.input,
    padding: SPACING.base,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
});
