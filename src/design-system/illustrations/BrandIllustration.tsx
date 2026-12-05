import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/design-system/theme/ThemeProvider';

export type IllustrationName =
  | 'welcome'
  | 'onboarding'
  | 'projects'
  | 'capture'
  | 'empty-journal'
  | 'empty-search'
  | 'empty-reports'
  | 'saved'
  | 'botanical-bg';

export interface BrandIllustrationProps {
  name: IllustrationName;
  width?: number;
  height?: number;
}

/**
 * Custom Warm Editorial SVG illustration suite for Morrow.
 * All illustrations read theme tokens dynamically and stay hidden from TalkBack.
 */
export function BrandIllustration({
  name,
  width = 220,
  height = 160,
}: BrandIllustrationProps) {
  const { colors } = useTheme();

  const commonProps = {
    width,
    height,
    accessible: false,
    importantForAccessibility: 'no-hide-descendants' as const,
  };

  switch (name) {
    case 'welcome':
      return (
        <Svg {...commonProps} viewBox="0 0 260 180" fill="none">
          <Ellipse cx="130" cy="146" rx="92" ry="18" fill={colors.secondarySurface} />
          <Path
            d="M52 132C52 88 86 52 130 52C174 52 208 88 208 132"
            fill={colors.clayAccent}
            fillOpacity="0.16"
          />
          <Circle cx="182" cy="54" r="18" fill={colors.clayAccent} fillOpacity="0.85" />
          {/* Open editorial journal */}
          <Rect
            x="64"
            y="64"
            width="132"
            height="82"
            rx="10"
            fill={colors.surface}
            stroke={colors.foreground}
            strokeWidth="2"
          />
          <Line x1="130" y1="64" x2="130" y2="146" stroke={colors.border} strokeWidth="1.8" />
          {/* Left page rulings */}
          <Path d="M80 86H116" stroke={colors.primaryOlive} strokeWidth="2.4" strokeLinecap="round" />
          <Path d="M80 99H114" stroke={colors.muted} strokeWidth="1.8" strokeLinecap="round" />
          <Path d="M80 112H110" stroke={colors.muted} strokeWidth="1.8" strokeLinecap="round" />
          <Path d="M80 125H104" stroke={colors.border} strokeWidth="1.8" strokeLinecap="round" />
          {/* Right page botanical leaf & rhythm */}
          <Path
            d="M146 124C146 104 159 88 178 84C178 104 166 120 146 124Z"
            fill={colors.primaryOlive}
            fillOpacity="0.3"
            stroke={colors.primaryOlive}
            strokeWidth="1.8"
          />
          <Path d="M146 124C155 110 165 98 178 84" stroke={colors.primaryOlive} strokeWidth="1.6" />
          <Circle cx="152" cy="84" r="3.5" fill={colors.clayAccent} />
        </Svg>
      );

    case 'onboarding':
      return (
        <Svg {...commonProps} viewBox="0 0 240 120" fill="none">
          <Path
            d="M12 86C52 54 96 98 142 66C180 40 206 62 228 48"
            stroke={colors.primaryOlive}
            strokeOpacity="0.35"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <Path
            d="M16 102C64 78 106 112 152 84C190 60 212 82 230 72"
            stroke={colors.clayAccent}
            strokeOpacity="0.3"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <Circle cx="142" cy="66" r="5" fill={colors.primaryOlive} fillOpacity="0.7" />
          <Circle cx="68" cy="70" r="3.5" fill={colors.clayAccent} fillOpacity="0.7" />
        </Svg>
      );

    case 'projects':
      return (
        <Svg {...commonProps} viewBox="0 0 220 140" fill="none">
          <Ellipse cx="110" cy="120" rx="76" ry="12" fill={colors.secondarySurface} />
          <Rect
            x="48"
            y="42"
            width="124"
            height="72"
            rx="12"
            fill={colors.secondarySurface}
            stroke={colors.border}
            strokeWidth="1.6"
          />
          <Rect
            x="58"
            y="30"
            width="46"
            height="18"
            rx="7"
            fill={colors.primaryOlive}
          />
          <Rect
            x="60"
            y="54"
            width="104"
            height="60"
            rx="10"
            fill={colors.surface}
            stroke={colors.foreground}
            strokeWidth="1.8"
          />
          <Circle cx="80" cy="76" r="6" fill={colors.clayAccent} />
          <Path d="M96 76H146" stroke={colors.foreground} strokeWidth="2.2" strokeLinecap="round" />
          <Path d="M74 94H134" stroke={colors.muted} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );

    case 'capture':
      return (
        <Svg {...commonProps} viewBox="0 0 120 72" fill="none">
          <Path
            d="M18 54C38 54 44 26 68 24C86 22 94 34 104 18"
            stroke={colors.primaryOlive}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <Circle cx="104" cy="18" r="5" fill={colors.clayAccent} />
          <Circle cx="68" cy="24" r="3" fill={colors.foreground} />
        </Svg>
      );

    case 'empty-journal':
      return (
        <Svg {...commonProps} viewBox="0 0 220 150" fill="none">
          <Ellipse cx="110" cy="128" rx="72" ry="11" fill={colors.secondarySurface} />
          <Rect
            x="64"
            y="28"
            width="92"
            height="96"
            rx="10"
            fill={colors.surface}
            stroke={colors.foreground}
            strokeWidth="1.8"
          />
          <Path d="M82 52H138" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          <Path d="M82 68H132" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          <Path d="M82 84H120" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          {/* Resting pen */}
          <G transform="rotate(-24 146 88)">
            <Rect
              x="136"
              y="52"
              width="10"
              height="58"
              rx="5"
              fill={colors.clayAccent}
              stroke={colors.foreground}
              strokeWidth="1.6"
            />
          </G>
          <Path
            d="M52 114C44 98 50 82 64 78C64 94 58 106 52 114Z"
            fill={colors.primaryOlive}
            fillOpacity="0.35"
          />
        </Svg>
      );

    case 'empty-search':
      return (
        <Svg {...commonProps} viewBox="0 0 220 150" fill="none">
          <Ellipse cx="110" cy="126" rx="68" ry="10" fill={colors.secondarySurface} />
          <Path d="M64 58H148" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          <Path d="M64 78H132" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          <Path d="M64 98H116" stroke={colors.border} strokeWidth="2" strokeLinecap="round" />
          <Circle
            cx="118"
            cy="68"
            r="26"
            fill={colors.surface}
            fillOpacity="0.85"
            stroke={colors.primaryOlive}
            strokeWidth="2.4"
          />
          <Line
            x1="137"
            y1="87"
            x2="158"
            y2="108"
            stroke={colors.foreground}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </Svg>
      );

    case 'empty-reports':
      return (
        <Svg {...commonProps} viewBox="0 0 220 150" fill="none">
          <Ellipse cx="110" cy="126" rx="76" ry="10" fill={colors.secondarySurface} />
          <Rect x="62" y="82" width="18" height="36" rx="5" fill={colors.secondarySurface} stroke={colors.border} strokeWidth="1.5" />
          <Rect x="88" y="58" width="18" height="60" rx="5" fill={colors.primaryOlive} fillOpacity="0.25" stroke={colors.primaryOlive} strokeWidth="1.5" />
          <Rect x="114" y="70" width="18" height="48" rx="5" fill={colors.secondarySurface} stroke={colors.border} strokeWidth="1.5" />
          <Rect x="140" y="44" width="18" height="74" rx="5" fill={colors.clayAccent} fillOpacity="0.25" stroke={colors.clayAccent} strokeWidth="1.5" />
          <Line x1="50" y1="118" x2="170" y2="118" stroke={colors.foreground} strokeWidth="1.8" strokeLinecap="round" />
        </Svg>
      );

    case 'saved':
      return (
        <Svg {...commonProps} viewBox="0 0 120 120" fill="none">
          <Circle cx="60" cy="60" r="44" fill={colors.clayAccent} fillOpacity="0.16" />
          <Circle cx="60" cy="60" r="30" fill={colors.primaryOlive} />
          <Path
            d="M47 60L56 69L74 51"
            stroke={colors.primaryOliveForeground}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case 'botanical-bg':
    default:
      return (
        <Svg {...commonProps} viewBox="0 0 220 220" fill="none">
          <Path
            d="M190 10C156 44 142 96 164 150C122 134 84 148 54 188"
            stroke={colors.primaryOlive}
            strokeOpacity="0.12"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <Path
            d="M164 96C136 86 112 96 100 120C128 124 152 114 164 96Z"
            fill={colors.primaryOlive}
            fillOpacity="0.08"
          />
          <Circle cx="188" cy="48" r="26" fill={colors.clayAccent} fillOpacity="0.06" />
        </Svg>
      );
  }
}
