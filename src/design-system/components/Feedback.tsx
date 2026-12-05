import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  BrandIllustration,
  type IllustrationName,
} from '@/design-system/illustrations/BrandIllustration';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useUiStore } from '@/features/shared/uiStore';
import { useReducedMotionPreference } from '@/shared/hooks/useReducedMotionPreference';

export interface EmptyStateProps {
  illustration: IllustrationName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  illustration,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.emptyWrap}>
      <BrandIllustration name={illustration} width={180} height={126} />
      <Text style={[TYPOGRAPHY.h3, { color: colors.foreground, textAlign: 'center' }]}>
        {title}
      </Text>
      <Text
        style={[
          TYPOGRAPHY.body,
          { color: colors.muted, textAlign: 'center', maxWidth: 300 },
        ]}
      >
        {description}
      </Text>
      {actionLabel && onAction ? (
        <SecondaryButton
          label={actionLabel}
          onPress={onAction}
          style={{ marginTop: SPACING.sm }}
        />
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: ErrorStateProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.errorCard,
        { backgroundColor: colors.surface, borderColor: colors.danger },
      ]}
    >
      <AlertCircle size={22} color={colors.danger} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
          {title}
        </Text>
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>{message}</Text>
      </View>
      {onRetry ? <SecondaryButton label="Retry" onPress={onRetry} /> : null}
    </View>
  );
}

export function LoadingSkeleton({ lines = 3 }: { lines?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.md, paddingVertical: SPACING.sm }} accessible={false}>
      {Array.from({ length: lines }).map((_, idx) => (
        <View
          key={idx}
          style={{
            height: idx === 0 ? 72 : 54,
            borderRadius: RADII.surface,
            backgroundColor: colors.secondarySurface,
            opacity: 0.75 - idx * 0.12,
          }}
        />
      ))}
    </View>
  );
}

export interface SyncIndicatorProps {
  status: 'synced' | 'syncing' | 'offline' | 'local_only' | 'conflict';
  pendingCount?: number;
  onPress?: () => void;
}

export function SyncIndicator({
  status,
  pendingCount = 0,
  onPress,
}: SyncIndicatorProps) {
  const { colors } = useTheme();

  let label = 'Synced';
  let tint = colors.success;
  let icon = <CheckCircle2 size={13} color={tint} />;

  if (status === 'syncing') {
    label = 'Syncing';
    tint = colors.primaryOlive;
    icon = <RefreshCw size={13} color={tint} />;
  } else if (status === 'offline') {
    label = pendingCount > 0 ? `Offline · ${pendingCount}` : 'Offline';
    tint = colors.warning;
    icon = <CloudOff size={13} color={tint} />;
  } else if (status === 'local_only') {
    label = 'On device';
    tint = colors.muted;
    icon = <CheckCircle2 size={13} color={tint} />;
  } else if (status === 'conflict') {
    label = 'Sync conflict';
    tint = colors.danger;
    icon = <AlertCircle size={13} color={tint} />;
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`Sync status: ${label}`}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={[
        styles.syncPill,
        { backgroundColor: colors.secondarySurface, borderColor: colors.border },
      ]}
    >
      {icon}
      <Text style={[TYPOGRAPHY.micro, { color: colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotionPreference();

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onCancel}
    >
      <View
        accessibilityViewIsModal
        style={[styles.dialogBackdrop, { backgroundColor: colors.scrim }]}
      >
        <Pressable
          accessibilityLabel="Dismiss dialog"
          onPress={onCancel}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>{title}</Text>
          <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>{message}</Text>
          <View style={styles.dialogActions}>
            <SecondaryButton
              label={cancelLabel}
              onPress={onCancel}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label={confirmLabel}
              tone={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function ToastHost() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[toasts.length - 1];
    if (!latest) return;
    const timer = setTimeout(() => dismiss(latest.id), 4200);
    return () => clearTimeout(timer);
  }, [toasts, dismiss]);

  if (toasts.length === 0) return null;

  const current = toasts[toasts.length - 1]!;
  const accent =
    current.tone === 'danger'
      ? colors.danger
      : current.tone === 'warning'
        ? colors.warning
        : current.tone === 'success'
          ? colors.success
          : colors.primaryOlive;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.toastWrap, { top: insets.top + SPACING.sm }]}
    >
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.toastCard,
          {
            backgroundColor: colors.foreground,
            borderLeftColor: accent,
          },
        ]}
      >
        <Text
          style={[TYPOGRAPHY.body, { color: colors.canvas, flex: 1 }]}
          numberOfLines={2}
        >
          {current.message}
        </Text>
        {current.actionLabel && current.onAction ? (
          <Pressable
            onPress={() => {
              current.onAction?.();
              dismiss(current.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={current.actionLabel}
            hitSlop={10}
            style={{
              minHeight: 40,
              justifyContent: 'center',
              paddingHorizontal: SPACING.sm,
              paddingVertical: 4,
            }}
          >
            <Text style={[TYPOGRAPHY.label, { color: colors.clayAccent, fontWeight: '700' }]}>
              {current.actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING['2xl'],
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.base,
    borderRadius: RADII.surface,
    borderWidth: 1,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dialogBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  dialogActions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  toastWrap: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    zIndex: 999,
    alignItems: 'center',
  },
  toastCard: {
    width: '100%',
    maxWidth: 520,
    borderRadius: RADII.input,
    borderLeftWidth: 4,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
});
