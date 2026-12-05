import type { ProjectColorKey } from '@/domain/entities';

export interface ThemeColors {
  canvas: string;
  surface: string;
  secondarySurface: string;
  foreground: string;
  primaryOlive: string;
  primaryOliveForeground: string;
  muted: string;
  clayAccent: string;
  border: string;
  captureButton: string;
  captureIcon: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  scrim: string;
}

export const LIGHT_COLORS: ThemeColors = {
  canvas: '#F5F4EF',
  surface: '#FFFFFF',
  secondarySurface: '#EAE9E1',
  foreground: '#252720',
  primaryOlive: '#777C63',
  primaryOliveForeground: '#FFFFFF',
  muted: '#85867D',
  clayAccent: '#B8795C',
  border: '#E5E3DA',
  captureButton: '#252720',
  captureIcon: '#F5F4EF',
  success: '#54745B',
  warning: '#A67A3E',
  danger: '#B65E55',
  info: '#667D83',
  scrim: 'rgba(25, 26, 23, 0.45)',
};

export const DARK_COLORS: ThemeColors = {
  canvas: '#191A17',
  surface: '#22231F',
  secondarySurface: '#2D2F28',
  foreground: '#F1F0E9',
  primaryOlive: '#A7AD8B',
  primaryOliveForeground: '#191A17',
  muted: '#A4A49A',
  clayAccent: '#D19A7B',
  border: '#383A32',
  captureButton: '#2D2F28',
  captureIcon: '#F1F0E9',
  success: '#6F9477',
  warning: '#C79958',
  danger: '#D17A71',
  info: '#849EA5',
  scrim: 'rgba(10, 11, 9, 0.65)',
};

export const PROJECT_COLORS: Record<
  ProjectColorKey,
  { label: string; light: string; dark: string }
> = {
  olive: { label: 'Sage Olive', light: '#777C63', dark: '#A7AD8B' },
  clay: { label: 'Terracotta Clay', light: '#B8795C', dark: '#D19A7B' },
  slate: { label: 'Mist Slate', light: '#667D83', dark: '#849EA5' },
  moss: { label: 'Forest Moss', light: '#54745B', dark: '#6F9477' },
  ochre: { label: 'Warm Ochre', light: '#A67A3E', dark: '#C79958' },
  plum: { label: 'Muted Plum', light: '#7E6570', dark: '#A88C98' },
  espresso: { label: 'Deep Espresso', light: '#6E5B4B', dark: '#9B8572' },
  cobalt: { label: 'Ink Cobalt', light: '#556A82', dark: '#7D95B0' },
};

export function resolveProjectColor(key: ProjectColorKey | string, isDark: boolean): string {
  const entry = PROJECT_COLORS[key as ProjectColorKey] ?? PROJECT_COLORS.olive;
  return isDark ? entry.dark : entry.light;
}
