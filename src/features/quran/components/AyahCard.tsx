import { BookMarked, Bookmark, MoreHorizontal } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { QuranFontSize, QuranTranslation } from '@/features/settings/types';
import { AppText, Badge, IconButton, useAppTheme } from '@/shared/components';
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
  bookmarkNote?: string | null;
  onOpenActions: (ayah: Ayah) => void;
}

export const AyahCard = memo(function AyahCard({
  ayah,
  surahNameLatin,
  translation,
  fontSize,
  isBookmarked,
  isLastRead,
  bookmarkNote,
  onOpenActions,
}: AyahCardProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();

  const arabicText = getAyahDisplayText(ayah.textUthmani, ayah.bismillahPrefixLen);
  const translationText =
    translation === 'none' ? null : getAyahTranslationText(ayah, translation);
  const transScale = TRANSLATION_SCALE[fontSize];
  const preset = ARABIC_PRESETS[fontSize];

  return (
    // accessible={false} keeps the verse text and actions button individually focusable.
    <Pressable
      testID={`ayah-card-${ayah.surahId}-${ayah.ayahNumber}`}
      accessible={false}
      onPress={() => onOpenActions(ayah)}
      style={{
        backgroundColor: tokens.surface,
        borderColor: isLastRead ? tokens.primary : tokens.iconMuted,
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
          gap: 8,
        }}
      >
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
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
          {isBookmarked ? (
            <View
              testID={`ayah-bookmarked-${ayah.surahId}-${ayah.ayahNumber}`}
              accessible
              accessibilityLabel={t('quran.reader.bookmarkedA11y')}
            >
              <Bookmark size={16} color={tokens.primary} fill={tokens.primary} strokeWidth={1.75} />
            </View>
          ) : null}
        </View>

        <IconButton
          testID={`ayah-actions-${ayah.surahId}-${ayah.ayahNumber}`}
          icon={MoreHorizontal}
          accessibilityLabel={t('quran.reader.actionsA11y', {
            surah: surahNameLatin,
            ayah: ayah.ayahNumber,
          })}
          onPress={() => onOpenActions(ayah)}
        />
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

      {bookmarkNote ? (
        <AppText
          testID={`ayah-note-${ayah.surahId}-${ayah.ayahNumber}`}
          numberOfLines={2}
          size={13}
          lineHeight={18}
          color={tokens.textSecondary}
          style={{ borderLeftWidth: 2, borderLeftColor: tokens.primary, paddingLeft: 8 }}
        >
          {bookmarkNote}
        </AppText>
      ) : null}
    </Pressable>
  );
});
