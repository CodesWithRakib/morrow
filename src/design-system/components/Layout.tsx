import { useRouter } from 'expo-router';
import { ArrowLeft, X } from 'lucide-react-native';
import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '@/design-system/components/Buttons';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useReducedMotionPreference } from '@/shared/hooks/useReducedMotionPreference';

export interface ScreenHeaderProps {
  title?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export function ScreenHeader({
  title,
  showBack = true,
  onBack,
  rightSlot,
}: ScreenHeaderProps) {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <View style={styles.headerRow}>
      <View style={styles.headerLeft}>
        {showBack ? (
          <IconButton
            accessibilityLabel="Go back"
            icon={<ArrowLeft size={22} color={colors.foreground} />}
            onPress={onBack ?? (() => router.back())}
          />
        ) : null}
        {title ? (
          <Text
            style={[TYPOGRAPHY.h3, { color: colors.foreground }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        ) : null}
      </View>
      <View style={styles.headerRight}>{rightSlot}</View>
    </View>
  );
}

export interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  keyboardAware?: boolean;
  bottomPadding?: number;
  style?: ViewStyle;
}

export function ScreenContainer({
  children,
  scroll = true,
  keyboardAware = false,
  bottomPadding = SPACING['2xl'],
  style,
}: ScreenContainerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingBottom: Math.max(insets.bottom, SPACING.base) + bottomPadding,
        },
        style,
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.maxWidthWrap}>{children}</View>
    </ScrollView>
  ) : (
    <View
      style={[
        styles.flexOne,
        styles.nonScrollContent,
        { paddingBottom: Math.max(insets.bottom, SPACING.base) },
        style,
      ]}
    >
      <View style={[styles.maxWidthWrap, styles.flexOne]}>{children}</View>
    </View>
  );

  return (
    <View
      style={[
        styles.flexOne,
        {
          backgroundColor: colors.canvas,
          paddingTop: insets.top,
        },
      ]}
    >
      {keyboardAware ? (
        <KeyboardAvoidingView
          style={styles.flexOne}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </View>
  );
}

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export function BottomSheet({ visible, onClose, title, children }: BottomSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionPreference();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.sheetOuter}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          accessibilityLabel="Close bottom sheet"
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheetCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, SPACING.lg),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.sheetHeader}>
            <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>{title}</Text>
            <IconButton
              accessibilityLabel="Close"
              icon={<X size={20} color={colors.muted} />}
              onPress={onClose}
            />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: SPACING.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    alignItems: 'center',
  },
  nonScrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    alignItems: 'center',
  },
  maxWidthWrap: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
  },
  sheetOuter: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  sheetCard: {
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    maxHeight: '90%',
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: SPACING.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
});
