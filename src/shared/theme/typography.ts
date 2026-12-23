import { Lexend_500Medium } from '@expo-google-fonts/lexend/500Medium';
import { Lexend_600SemiBold } from '@expo-google-fonts/lexend/600SemiBold';
import { Lexend_700Bold } from '@expo-google-fonts/lexend/700Bold';
import { ScheherazadeNew_400Regular } from '@expo-google-fonts/scheherazade-new/400Regular';
import { SourceSans3_400Regular } from '@expo-google-fonts/source-sans-3/400Regular';
import { SourceSans3_500Medium } from '@expo-google-fonts/source-sans-3/500Medium';
import { SourceSans3_600SemiBold } from '@expo-google-fonts/source-sans-3/600SemiBold';
import type { TextStyle } from 'react-native';

export const FONT_FAMILIES = {
  lexendMedium: 'Lexend_500Medium',
  lexendSemiBold: 'Lexend_600SemiBold',
  lexendBold: 'Lexend_700Bold',
  sansRegular: 'SourceSans3_400Regular',
  sansMedium: 'SourceSans3_500Medium',
  sansSemiBold: 'SourceSans3_600SemiBold',
  arabicRegular: 'ScheherazadeNew_400Regular',
} as const;

export const FONT_ASSETS = {
  Lexend_500Medium,
  Lexend_600SemiBold,
  Lexend_700Bold,
  SourceSans3_400Regular,
  SourceSans3_500Medium,
  SourceSans3_600SemiBold,
  ScheherazadeNew_400Regular,
} as const;

export interface ArabicPreset {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly paddingVertical: number;
}

export const ARABIC_PRESETS = {
  S: { fontSize: 24, lineHeight: 52, paddingVertical: 8 },
  M: { fontSize: 28, lineHeight: 60, paddingVertical: 8 },
  L: { fontSize: 32, lineHeight: 68, paddingVertical: 8 },
  XL: { fontSize: 38, lineHeight: 80, paddingVertical: 8 },
} as const satisfies Record<'S' | 'M' | 'L' | 'XL', ArabicPreset>;

export const ARABIC_TEXT_BASE_STYLE: TextStyle = {
  fontFamily: 'ScheherazadeNew_400Regular',
  includeFontPadding: true,
  textAlign: 'right',
  writingDirection: 'rtl',
};

export const MAX_FONT_SIZE_MULTIPLIER = 1.35;
export const MIN_FONT_SIZE = 12;
