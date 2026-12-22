export type ThemeMode = 'light' | 'dark';

export interface ThemeTokens {
  readonly background: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly iconMuted: string;
  readonly primary: string;
  readonly primaryPressed: string;
  readonly onPrimary: string;
  readonly primarySubtle: string;
  readonly primaryTextOnSubtle: string;
  readonly accentText: string;
  readonly accentBorder: string;
  readonly accentSubtle: string;
  readonly errorText: string;
  readonly errorSubtle: string;
  readonly success: string;
  readonly disabledBg: string;
  readonly disabledText: string;
}

export interface HeroTokens {
  readonly bgStart: string;
  readonly bgEnd: string;
  readonly border: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly time: string;
  readonly countdown: string;
  readonly meta: string;
  readonly track: string;
  readonly fill: string;
}

export const LIGHT_TOKENS: ThemeTokens = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  border: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  iconMuted: '#64748B',
  primary: '#007956',
  primaryPressed: '#005F46',
  onPrimary: '#FFFFFF',
  primarySubtle: '#ECFDF5',
  primaryTextOnSubtle: '#005F46',
  accentText: '#B45309',
  accentBorder: '#F59E0B',
  accentSubtle: '#FEF3C7',
  errorText: '#B91C1C',
  errorSubtle: '#FEF2F2',
  success: '#047857',
  disabledBg: '#E2E8F0',
  disabledText: '#475569',
} as const;

export const DARK_TOKENS: ThemeTokens = {
  background: '#0B1117',
  surface: '#131C24',
  surfaceElevated: '#1A2632',
  border: '#253341',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  iconMuted: '#94A3B8',
  primary: '#10B981',
  primaryPressed: '#34D399',
  onPrimary: '#052E1F',
  primarySubtle: '#0D261F',
  primaryTextOnSubtle: '#34D399',
  accentText: '#F59E0B',
  accentBorder: '#92400E',
  accentSubtle: '#2B1F0A',
  errorText: '#F87171',
  errorSubtle: '#2D1416',
  success: '#34D399',
  disabledBg: '#1A2632',
  disabledText: '#94A3B8',
} as const;

export const HERO_TOKENS: Record<ThemeMode, HeroTokens> = {
  light: {
    bgStart: '#007956',
    bgEnd: '#005F46',
    border: 'transparent',
    eyebrow: '#D1FAE5',
    title: '#FFFFFF',
    time: '#ECFDF5',
    countdown: '#FFFFFF',
    meta: '#D1FAE5',
    track: 'rgba(255,255,255,0.28)',
    fill: '#FFFFFF',
  },
  dark: {
    bgStart: '#0D261F',
    bgEnd: '#0D261F',
    border: '#065F46',
    eyebrow: '#A7F3D0',
    title: '#F1F5F9',
    time: '#34D399',
    countdown: '#F1F5F9',
    meta: '#A7F3D0',
    track: '#1A3A30',
    fill: '#10B981',
  },
} as const;

export function getThemeTokens(scheme: ThemeMode | null | undefined): ThemeTokens {
  return scheme === 'dark' ? DARK_TOKENS : LIGHT_TOKENS;
}

export function useThemeTokens(scheme: ThemeMode | null | undefined): ThemeTokens {
  return getThemeTokens(scheme);
}
