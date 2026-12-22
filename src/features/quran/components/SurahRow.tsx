import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { AppText, useAppTheme } from '@/shared/components';
import { ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

import { getSurahLocalizedMeaning } from '../quranRepository';
import type { QuranTranslationLang, Surah } from '../types';

export interface SurahRowProps {
  surah: Surah;
  displayLang: QuranTranslationLang;
  onPress: (surahId: number) => void;
}

export const SurahRow = memo(function SurahRow({
  surah,
  displayLang,
  onPress,
}: SurahRowProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);
  const meaning = getSurahLocalizedMeaning(surah, displayLang);
  const revelation = t(`quran.revelation.${surah.revelationType}`);
  const countLabel = t('quran.ayahCount', { count: surah.ayahCount });

  return (
    <Pressable
      testID={`surah-row-${surah.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${surah.id}. ${surah.nameLatin}, ${meaning}, ${revelation}, ${countLabel}`}
      onPress={() => onPress(surah.id)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      android_ripple={{ color: tokens.border }}
      style={{
        minHeight: 68,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: tokens.border,
        backgroundColor: pressed ? tokens.surfaceElevated : tokens.surface,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 9999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.primarySubtle,
          borderWidth: 1,
          borderColor: tokens.border,
          flexShrink: 0,
        }}
      >
        <AppText font="sansSemiBold" size={12} lineHeight={16} color={tokens.primaryTextOnSubtle}>
          {surah.id}
        </AppText>
      </View>

      <View style={{ flex: 1, gap: 2 }}>
        <AppText font="lexendSemiBold" size={16} lineHeight={22} color={tokens.textPrimary}>
          {surah.nameLatin}
        </AppText>
        <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
          {`${meaning} · ${revelation} · ${countLabel}`}
        </AppText>
      </View>

      <Text
        testID={`surah-ar-${surah.id}`}
        allowFontScaling={false}
        style={[
          ARABIC_TEXT_BASE_STYLE,
          {
            fontSize: 22,
            lineHeight: 44,
            color: tokens.textPrimary,
            flexShrink: 0,
            marginLeft: 4,
          },
        ]}
      >
        {surah.nameAr}
      </Text>
    </Pressable>
  );
});
