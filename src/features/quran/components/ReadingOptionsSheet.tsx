import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import type { QuranFontSize, QuranReaderMode } from '@/features/settings/types';
import { ActionButton, AppText, BottomSheet, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

const READER_MODES: readonly { mode: QuranReaderMode; labelKey: string }[] = [
  { mode: 'cards', labelKey: 'quran.reader.modeCards' },
  { mode: 'mushaf', labelKey: 'quran.reader.modeMushaf' },
];
const FONT_SIZES: readonly QuranFontSize[] = ['S', 'M', 'L', 'XL'];

export interface ReadingOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function ReadingOptionsSheet({
  visible,
  onClose,
}: ReadingOptionsSheetProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const locale = useSettingsStore((s) => s.locale);
  const quranTranslation = useSettingsStore((s) => s.quranTranslation);
  const quranFontSize = useSettingsStore((s) => s.quranFontSize);
  const setQuranTranslation = useSettingsStore((s) => s.setQuranTranslation);
  const setQuranFontSize = useSettingsStore((s) => s.setQuranFontSize);
  const quranReaderMode = useSettingsStore((s) => s.quranReaderMode);
  const setQuranReaderMode = useSettingsStore((s) => s.setQuranReaderMode);

  return (
    <BottomSheet
      visible={visible}
      title={t('quran.reader.optionsTitle')}
      onClose={onClose}
    >
      <View style={{ gap: 8 }}>
        <AppText font="sansSemiBold">{t('quran.reader.modeLabel')}</AppText>
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {READER_MODES.map(({ mode, labelKey }) => (
            <ActionButton
              key={mode}
              testID={`reading-opt-mode-${mode}`}
              label={t(labelKey)}
              selected={quranReaderMode === mode}
              onPress={() => setQuranReaderMode(mode)}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 8, marginTop: 8 }}>
        <AppText font="sansSemiBold">{t('settings.quranTranslation.label')}</AppText>
        {quranReaderMode === 'mushaf' ? (
          <AppText
            testID="mushaf-translation-note"
            size={13}
            lineHeight={18}
            color={tokens.textSecondary}
          >
            {t('quran.reader.mushafTranslationNote')}
          </AppText>
        ) : (
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          >
            <ActionButton
              testID="reading-opt-trans-show"
              label={t('settings.quranTranslation.show')}
              selected={quranTranslation !== 'none'}
              onPress={() => setQuranTranslation(locale)}
            />
            <ActionButton
              testID="reading-opt-trans-none"
              label={t('settings.quranTranslation.none')}
              selected={quranTranslation === 'none'}
              onPress={() => setQuranTranslation('none')}
            />
          </View>
        )}
      </View>

      <View style={{ gap: 8, marginTop: 8 }}>
        <AppText font="sansSemiBold">{t('settings.quranFontSize.label')}</AppText>
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {FONT_SIZES.map((size) => (
            <ActionButton
              key={size}
              testID={`reading-opt-size-${size}`}
              label={t(`settings.quranFontSize.${size}`)}
              selected={quranFontSize === size}
              onPress={() => setQuranFontSize(size)}
            />
          ))}
        </View>
      </View>

      <View
        style={{
          marginTop: 8,
          padding: 12,
          borderRadius: 12,
          backgroundColor: tokens.surfaceElevated,
          gap: 4,
        }}
      >
        <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
          {t('settings.quranFontSize.previewLabel')}
        </AppText>
        <Text
          testID="reading-opt-preview"
          allowFontScaling={false}
          style={[
            ARABIC_TEXT_BASE_STYLE,
            ARABIC_PRESETS[quranFontSize],
            { color: tokens.textPrimary },
          ]}
        >
          {t('settings.quranFontSize.previewSample')}
        </Text>
      </View>
    </BottomSheet>
  );
}
