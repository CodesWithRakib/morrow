import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import type { ThemePreference } from '@/domain/entities';
import { DARK_COLORS, LIGHT_COLORS, type ThemeColors } from '@/design-system/tokens/colors';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedMode: 'light' | 'dark';
  isDark: boolean;
  colors: ThemeColors;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolvedMode: 'light',
  isDark: false,
  colors: LIGHT_COLORS,
  setPreference: () => undefined,
});

export interface ThemeProviderProps {
  preference: ThemePreference;
  onChangePreference: (next: ThemePreference) => void;
  children: React.ReactNode;
}

export function ThemeProvider({
  preference,
  onChangePreference,
  children,
}: ThemeProviderProps) {
  const systemScheme = useColorScheme();

  const value = useMemo<ThemeContextValue>(() => {
    const resolvedMode: 'light' | 'dark' =
      preference === 'system'
        ? systemScheme === 'dark'
          ? 'dark'
          : 'light'
        : preference;
    const isDark = resolvedMode === 'dark';
    return {
      preference,
      resolvedMode,
      isDark,
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
      setPreference: onChangePreference,
    };
  }, [preference, systemScheme, onChangePreference]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
