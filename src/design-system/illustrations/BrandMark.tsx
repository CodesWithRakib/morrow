import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/design-system/theme/ThemeProvider';

export interface BrandMarkProps {
  size?: number;
}

/**
 * Original geometric Morrow mark: an open ledger page with a rising clay horizon arc.
 */
export function BrandMark({ size = 32 }: BrandMarkProps) {
  const { colors } = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Rect
        x="4"
        y="4"
        width="32"
        height="32"
        rx="10"
        fill={colors.secondarySurface}
        stroke={colors.border}
        strokeWidth="1.2"
      />
      <Path
        d="M11 26C11 19.925 15.029 15 20 15C24.971 15 29 19.925 29 26"
        stroke={colors.clayAccent}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <Circle cx="20" cy="12" r="2.2" fill={colors.primaryOlive} />
      <Path
        d="M10 26.5H30"
        stroke={colors.foreground}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Path
        d="M14 30.5H26"
        stroke={colors.muted}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </Svg>
  );
}
