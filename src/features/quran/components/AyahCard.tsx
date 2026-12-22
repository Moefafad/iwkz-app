import { BookMarked, Bookmark } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { QuranFontSize, QuranTranslation } from '@/features/settings/types';
import { AppText, Badge, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

import { getAyahDisplayText } from '../bismillah';
import { getAyahTranslationText } from '../quranRepository';
import type { Ayah } from '../types';

const TRANSLATION_SCALE: Record<QuranFontSize, { size: number; lineHeight: number }> = {
  S: { size: 13, lineHeight: 20 },
  M: { size: 15, lineHeight: 22 },
  L: { size: 17, lineHeight: 26 },
  XL: { size: 19, lineHeight: 28 },
};

export interface AyahCardProps {
  ayah: Ayah;
  surahNameLatin: string;
  translation: QuranTranslation;
  fontSize: QuranFontSize;
  isBookmarked: boolean;
  isLastRead: boolean;
  onToggleBookmark: (surahId: number, ayahNumber: number) => void;
  onMarkLastRead: (surahId: number, ayahNumber: number) => void;
}

export const AyahCard = memo(function AyahCard({
  ayah,
  surahNameLatin,
  translation,
  fontSize,
  isBookmarked,
  isLastRead,
  onToggleBookmark,
  onMarkLastRead,
}: AyahCardProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();

  const arabicText = getAyahDisplayText(ayah.textUthmani, ayah.bismillahPrefixLen);
  const translationText =
    translation === 'none' ? null : getAyahTranslationText(ayah, translation);
  const transScale = TRANSLATION_SCALE[fontSize];
  const preset = ARABIC_PRESETS[fontSize];

  return (
    <View
      testID={`ayah-card-${ayah.surahId}-${ayah.ayahNumber}`}
      style={{
        backgroundColor: tokens.surface,
        borderColor: isLastRead ? tokens.primary : tokens.border,
        borderWidth: 1,
        borderRadius: 16,
        padding: 16,
        gap: 12,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Badge
            variant="primary"
            label={`${ayah.surahId}:${ayah.ayahNumber}`}
          />
          {isLastRead ? (
            <Badge
              variant="neutral"
              icon={BookMarked}
              label={t('quran.reader.lastReadBadge')}
            />
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            testID={`mark-last-read-${ayah.surahId}-${ayah.ayahNumber}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isLastRead }}
            accessibilityLabel={t('quran.reader.markLastReadA11y', {
              surah: surahNameLatin,
              ayah: ayah.ayahNumber,
            })}
            onPress={() => onMarkLastRead(ayah.surahId, ayah.ayahNumber)}
            android_ripple={{ color: tokens.border }}
            style={{
              minHeight: 48,
              minWidth: 48,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingHorizontal: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: isLastRead ? tokens.primary : tokens.border,
              backgroundColor: isLastRead ? tokens.primarySubtle : tokens.surface,
            }}
          >
            <BookMarked
              size={18}
              color={isLastRead ? tokens.primaryTextOnSubtle : tokens.textSecondary}
              strokeWidth={1.75}
            />
            <AppText
              font="sansSemiBold"
              size={12}
              lineHeight={16}
              color={isLastRead ? tokens.primaryTextOnSubtle : tokens.textPrimary}
            >
              {t('quran.reader.markLastRead')}
            </AppText>
          </Pressable>

          <Pressable
            testID={`bookmark-toggle-${ayah.surahId}-${ayah.ayahNumber}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isBookmarked }}
            accessibilityLabel={
              isBookmarked
                ? t('quran.reader.bookmarkRemoveA11y', {
                    surah: surahNameLatin,
                    ayah: ayah.ayahNumber,
                  })
                : t('quran.reader.bookmarkAddA11y', {
                    surah: surahNameLatin,
                    ayah: ayah.ayahNumber,
                  })
            }
            onPress={() => onToggleBookmark(ayah.surahId, ayah.ayahNumber)}
            android_ripple={{ color: tokens.border }}
            style={{
              width: 48,
              height: 48,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: isBookmarked ? tokens.primary : tokens.border,
              backgroundColor: isBookmarked ? tokens.primarySubtle : tokens.surface,
            }}
          >
            <Bookmark
              size={20}
              color={isBookmarked ? tokens.primary : tokens.textPrimary}
              fill={isBookmarked ? tokens.primary : 'none'}
              strokeWidth={1.75}
            />
          </Pressable>
        </View>
      </View>

      <Text
        testID={`ayah-ar-${ayah.surahId}-${ayah.ayahNumber}`}
        allowFontScaling={false}
        style={[
          ARABIC_TEXT_BASE_STYLE,
          preset,
          { color: tokens.textPrimary },
        ]}
      >
        {arabicText}
      </Text>

      {translationText ? (
        <AppText
          testID={`ayah-trans-${ayah.surahId}-${ayah.ayahNumber}`}
          size={transScale.size}
          lineHeight={transScale.lineHeight}
          color={tokens.textSecondary}
        >
          {translationText}
        </AppText>
      ) : null}
    </View>
  );
});
