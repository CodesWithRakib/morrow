import React, { forwardRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';

export interface TextFieldProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  rightElement?: React.ReactNode;
  containerStyle?: ViewStyle;
}

type TextInputInstance = React.ComponentRef<typeof TextInput>;

export const TextField = forwardRef<TextInputInstance, TextFieldProps>(function TextField(
  {
    label,
    error,
    helperText,
    rightElement,
    containerStyle,
    style,
    onFocus,
    onBlur,
    accessibilityLabel,
    accessibilityHint,
    ...rest
  },
  ref
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.danger
    : focused
      ? colors.primaryOlive
      : colors.border;

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? (
        <Text style={[TYPOGRAPHY.label, { color: colors.foreground }]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: colors.surface,
            borderColor,
          },
        ]}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={accessibilityHint ?? helperText}
          placeholderTextColor={colors.muted}
          style={[
            TYPOGRAPHY.bodyLarge,
            styles.input,
            { color: colors.foreground },
            style,
          ]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
      </View>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[TYPOGRAPHY.label, { color: colors.danger }]}
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
});

export interface TextAreaProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  minHeight?: number;
  containerStyle?: ViewStyle;
}

export const TextArea = forwardRef<TextInputInstance, TextAreaProps>(function TextArea(
  {
    label,
    error,
    helperText,
    minHeight = 104,
    containerStyle,
    style,
    onFocus,
    onBlur,
    accessibilityLabel,
    accessibilityHint,
    ...rest
  },
  ref
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.danger
    : focused
      ? colors.primaryOlive
      : colors.border;

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? (
        <Text style={[TYPOGRAPHY.label, { color: colors.foreground }]}>{label}</Text>
      ) : null}
      <TextInput
        ref={ref}
        multiline
        textAlignVertical="top"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint ?? helperText}
        placeholderTextColor={colors.muted}
        style={[
          TYPOGRAPHY.bodyLarge,
          styles.textArea,
          {
            minHeight,
            backgroundColor: colors.surface,
            borderColor,
            color: colors.foreground,
          },
          style,
        ]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[TYPOGRAPHY.label, { color: colors.danger }]}
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.xs,
  },
  inputBox: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.base,
  },
  input: {
    flex: 1,
    paddingVertical: SPACING.md,
  },
  rightSlot: {
    marginLeft: SPACING.xs,
  },
  textArea: {
    borderRadius: RADII.input,
    borderWidth: 1,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
  },
});
