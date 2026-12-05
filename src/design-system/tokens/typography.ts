import type { TextStyle } from 'react-native';

export const FONT_FAMILIES = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
} as const;

export const TYPOGRAPHY: Record<
  'display' | 'h1' | 'h2' | 'h3' | 'bodyLarge' | 'body' | 'label' | 'micro',
  TextStyle
> = {
  display: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '500',
    fontFamily: FONT_FAMILIES.medium,
    letterSpacing: -0.7,
  },
  h1: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    fontFamily: FONT_FAMILIES.semibold,
    letterSpacing: -0.5,
  },
  h2: {
    fontSize: 23,
    lineHeight: 29,
    fontWeight: '600',
    fontFamily: FONT_FAMILIES.semibold,
    letterSpacing: -0.3,
  },
  h3: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    fontFamily: FONT_FAMILIES.semibold,
    letterSpacing: -0.2,
  },
  bodyLarge: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    fontFamily: FONT_FAMILIES.regular,
    letterSpacing: 0,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    fontFamily: FONT_FAMILIES.regular,
    letterSpacing: 0,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    fontFamily: FONT_FAMILIES.medium,
    letterSpacing: 0.2,
  },
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    fontFamily: FONT_FAMILIES.medium,
    letterSpacing: 0.3,
  },
};

export const TABULAR_NUMS_STYLE: TextStyle = {
  fontVariant: ['tabular-nums'],
};
