import React from 'react';
import { Text, View, type TextProps, type ViewStyle } from 'react-native';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { SPACING } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import { formatDurationCompact, formatTimerClock } from '@/shared/utils/dates';

export interface EditorialTitleProps {
  title: string;
  subtitle?: string;
  size?: 'display' | 'h1' | 'h2';
}

export function EditorialTitle({ title, subtitle, size = 'h1' }: EditorialTitleProps) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.xs }}>
      <Text
        accessibilityRole="header"
        style={[TYPOGRAPHY[size], { color: colors.foreground }]}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export interface SectionHeadingProps {
  title: string;
  rightSlot?: React.ReactNode;
  style?: ViewStyle;
}

export function SectionHeading({ title, rightSlot, style }: SectionHeadingProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: SPACING.xs,
        },
        style,
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[
          TYPOGRAPHY.label,
          { color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.7 },
        ]}
      >
        {title}
      </Text>
      {rightSlot}
    </View>
  );
}

export interface DurationTextProps extends TextProps {
  seconds: number;
  variant?: 'h2' | 'h3' | 'body' | 'label' | 'micro';
  color?: string;
}

export function DurationText({
  seconds,
  variant = 'body',
  color,
  style,
  ...rest
}: DurationTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      style={[
        TYPOGRAPHY[variant],
        TABULAR_NUMS_STYLE,
        { color: color ?? colors.foreground },
        style,
      ]}
      {...rest}
    >
      {formatDurationCompact(seconds)}
    </Text>
  );
}

export interface TimerDisplayProps {
  seconds: number;
  status: 'running' | 'paused';
  size?: 'large' | 'compact';
}

export function TimerDisplay({ seconds, status, size = 'large' }: TimerDisplayProps) {
  const { colors } = useTheme();
  const textStyle = size === 'large' ? { ...TYPOGRAPHY.display, fontSize: 44, lineHeight: 50 } : TYPOGRAPHY.h3;
  return (
    <Text
      accessibilityLabel={`Elapsed time ${formatTimerClock(seconds)}, ${status}`}
      accessibilityLiveRegion="none"
      style={[
        textStyle,
        TABULAR_NUMS_STYLE,
        {
          color: status === 'running' ? colors.foreground : colors.muted,
          letterSpacing: -0.5,
        },
      ]}
    >
      {formatTimerClock(seconds)}
    </Text>
  );
}

export interface StatDisplayProps {
  label: string;
  value: string;
  hint?: string;
}

export function StatDisplay({ label, value, hint }: StatDisplayProps) {
  const { colors } = useTheme();
  return (
    <View style={{ minWidth: 96, flex: 1, gap: 2 }}>
      <Text style={[TYPOGRAPHY.label, { color: colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[TYPOGRAPHY.h2, TABULAR_NUMS_STYLE, { color: colors.foreground }]}
        numberOfLines={1}
      >
        {value}
      </Text>
      {hint ? (
        <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
