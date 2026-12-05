import { useRouter } from 'expo-router';
import { ArrowLeft, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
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
            style={styles.backButton}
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
  dismissDisabled?: boolean;
  initialSnap?: 'compact' | 'expanded';
}

export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  dismissDisabled = false,
  initialSnap = 'compact',
}: BottomSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionPreference();

  const [expanded, setExpanded] = useState(initialSnap === 'expanded');
  const [isClosing, setIsClosing] = useState(false);
  const [translateY] = useState(() => new Animated.Value(0));
  const [backdropOpacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      translateY.setValue(0);
      backdropOpacity.setValue(1);
      return;
    }
    translateY.setValue(240);
    backdropOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        damping: 24,
        stiffness: 260,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, reducedMotion, translateY, visible]);

  const handleSafeDismiss = useCallback(() => {
    if (dismissDisabled || isClosing) return;
    setExpanded(initialSnap === 'expanded');
    if (reducedMotion) {
      onClose();
      return;
    }
    setIsClosing(true);
    const offscreenY = Math.max(360, Dimensions.get('window').height * 0.55);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: offscreenY,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Do NOT reset translateY to 0 here; Modal closes immediately while still off-screen,
      // preventing any close -> reopen -> close visual flash.
      setIsClosing(false);
      onClose();
    });
  }, [backdropOpacity, dismissDisabled, initialSnap, isClosing, onClose, reducedMotion, translateY]);

  const handleDragRelease = useCallback(
    (dy: number, vy: number, dx: number) => {
      // Treat tiny tap on the drag handle as an explicit collapse/close step
      const isTap = Math.abs(dy) < 6 && Math.abs(dx) < 6;
      if (isTap) {
        if (expanded) {
          setExpanded(false);
        } else {
          handleSafeDismiss();
        }
        return;
      }

      if (dy < -36 || vy < -0.45) {
        setExpanded(true);
        Animated.spring(translateY, {
          toValue: 0,
          damping: 22,
          stiffness: 240,
          useNativeDriver: true,
        }).start();
        return;
      }

      if (!dismissDisabled && (dy > 52 || vy > 0.45)) {
        if (expanded && dy < 140 && vy < 0.9) {
          setExpanded(false);
          Animated.spring(translateY, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            useNativeDriver: true,
          }).start();
          return;
        }
        handleSafeDismiss();
        return;
      }

      Animated.spring(translateY, {
        toValue: 0,
        damping: 22,
        stiffness: 240,
        useNativeDriver: true,
      }).start();
    },
    [dismissDisabled, expanded, handleSafeDismiss, translateY]
  );

  const handlePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, g) =>
          Math.abs(g.dy) > 4 && Math.abs(g.dy) >= Math.abs(g.dx),
        onPanResponderMove: (_evt, g) => {
          if (g.dy >= 0) {
            translateY.setValue(g.dy);
          } else {
            translateY.setValue(Math.max(-32, g.dy * 0.35));
          }
        },
        onPanResponderRelease: (_evt, g) => {
          handleDragRelease(g.dy, g.vy, g.dx);
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            useNativeDriver: true,
          }).start();
        },
      }),
    [handleDragRelease, translateY]
  );

  const headerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          Math.abs(g.dy) > 5 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_evt, g) => {
          if (g.dy >= 0) {
            translateY.setValue(g.dy);
          } else {
            translateY.setValue(Math.max(-32, g.dy * 0.35));
          }
        },
        onPanResponderRelease: (_evt, g) => {
          handleDragRelease(g.dy, g.vy, g.dx);
        },
      }),
    [handleDragRelease, translateY]
  );

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={handleSafeDismiss}
    >
      <KeyboardAvoidingView
        accessibilityViewIsModal
        style={styles.sheetOuter}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Animated.View
          style={[
            styles.backdrop,
            { backgroundColor: colors.scrim, opacity: backdropOpacity },
          ]}
        >
          <Pressable
            accessibilityLabel="Close bottom sheet"
            onPress={handleSafeDismiss}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              maxHeight: expanded ? '92%' : '80%',
              paddingBottom: Math.max(insets.bottom, SPACING.lg),
              transform: [{ translateY }],
            },
          ]}
        >
          <View
            {...handlePanResponder.panHandlers}
            style={styles.handleHitArea}
            accessibilityRole="button"
            accessibilityLabel="Drag handle"
            accessibilityHint="Tap or swipe down to move bottom, swipe up to expand"
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>
          <View {...headerPanResponder.panHandlers} style={styles.sheetHeader}>
            <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>{title}</Text>
            <IconButton
              accessibilityLabel="Close"
              icon={<X size={20} color={colors.muted} />}
              onPress={handleSafeDismiss}
              disabled={dismissDisabled}
            />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </Animated.View>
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
    paddingHorizontal: 0,
  },
  backButton: {
    marginLeft: -10,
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
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH + SPACING.lg * 2,
    alignSelf: 'center',
  },
  handleHitArea: {
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: SPACING.md,
  },
});
