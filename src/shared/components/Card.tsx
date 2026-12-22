import { useColorScheme, Text, View, type TextProps, type TextStyle, type ViewProps } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import {
  FONT_FAMILIES,
  MAX_FONT_SIZE_MULTIPLIER,
  useThemeTokens,
  type ThemeMode,
} from '@/shared/theme';

export function useAppTheme() {
  const preference = useSettingsStore((s) => s.themePreference);
  const system = useColorScheme();
  const scheme: ThemeMode =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const tokens = useThemeTokens(scheme);
  return { scheme, tokens };
}

export type AppTextProps = TextProps & {
  font?: keyof typeof FONT_FAMILIES;
  size?: number;
  lineHeight?: number;
  color?: string;
};

/** UI (non-Arabic) text: per-weight font family and capped Dynamic Type. */
export function AppText({
  font = 'sansRegular',
  size = 15,
  lineHeight,
  color,
  style,
  ...rest
}: AppTextProps) {
  const { tokens } = useAppTheme();
  const base: TextStyle = {
    fontFamily: FONT_FAMILIES[font],
    fontSize: size,
    lineHeight: lineHeight ?? Math.round(size * 1.4),
    color: color ?? tokens.textPrimary,
  };
  return <Text maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER} style={[base, style]} {...rest} />;
}

export function Card({ style, ...rest }: ViewProps) {
  const { tokens } = useAppTheme();
  return (
    <View
      style={[
        {
          backgroundColor: tokens.surface,
          borderColor: tokens.border,
          borderWidth: 1,
          borderRadius: 16,
          padding: 16,
        },
        style,
      ]}
      {...rest}
    />
  );
}
