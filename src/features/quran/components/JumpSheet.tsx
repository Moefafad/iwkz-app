import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View } from 'react-native';

import { ActionButton, AppText, BottomSheet, useAppTheme } from '@/shared/components';
import { FONT_FAMILIES, MAX_FONT_SIZE_MULTIPLIER } from '@/shared/theme';

import { MUSHAF_MAX_PAGE, MUSHAF_MIN_PAGE } from '../mushafLayout';
import type { JuzStart } from '../quranRepository';
import type { Surah } from '../types';

const TABS = [
  { id: 'surah', labelKey: 'quran.mushaf.tabSurah' },
  { id: 'juz', labelKey: 'quran.mushaf.tabJuz' },
  { id: 'page', labelKey: 'quran.mushaf.tabPage' },
] as const;

type JumpTab = (typeof TABS)[number]['id'];

export interface JumpSheetProps {
  visible: boolean;
  currentSurahId: number;
  currentJuz: number;
  currentPage: number;
  surahs: readonly Surah[];
  juzStarts: readonly JuzStart[];
  onJumpToJuz: (juzStart: JuzStart) => void;
  onJumpToPage: (page: number) => void;
  onJumpToSurah: (surahId: number) => void;
  onClose: () => void;
}

export function JumpSheet({ visible, onClose, ...rest }: JumpSheetProps) {
  const { t } = useTranslation();
  return (
    <BottomSheet visible={visible} title={t('quran.mushaf.jumpTitle')} onClose={onClose}>
      {/* Mounted per opening so the tab and typed page never carry over. */}
      {visible ? <JumpContent {...rest} /> : null}
    </BottomSheet>
  );
}

function JumpRow({
  testID,
  title,
  detail,
  current,
  onPress,
}: {
  testID: string;
  title: string;
  detail: string;
  current: boolean;
  onPress: () => void;
}) {
  const { tokens } = useAppTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: current }}
      onPress={onPress}
      android_ripple={{ color: tokens.border }}
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: current ? tokens.primary : tokens.iconMuted,
        backgroundColor: current ? tokens.primarySubtle : tokens.surface,
      }}
    >
      <AppText
        font="sansSemiBold"
        color={current ? tokens.primaryTextOnSubtle : tokens.textPrimary}
        style={{ flex: 1 }}
      >
        {title}
      </AppText>
      <AppText
        size={12}
        lineHeight={16}
        color={current ? tokens.primaryTextOnSubtle : tokens.textSecondary}
        style={{ flexShrink: 1, textAlign: 'right' }}
      >
        {detail}
      </AppText>
    </Pressable>
  );
}

function JumpContent({
  currentSurahId,
  currentJuz,
  currentPage,
  surahs,
  juzStarts,
  onJumpToJuz,
  onJumpToPage,
  onJumpToSurah,
}: Omit<JumpSheetProps, 'visible' | 'onClose'>) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const [tab, setTab] = useState<JumpTab>('surah');
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [invalid, setInvalid] = useState(false);

  const submitPage = () => {
    const page = /^\d+$/.test(pageInput.trim()) ? Number(pageInput) : Number.NaN;
    if (page >= MUSHAF_MIN_PAGE && page <= MUSHAF_MAX_PAGE) {
      onJumpToPage(page);
    } else {
      setInvalid(true);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
        {TABS.map(({ id, labelKey }) => {
          const selected = tab === id;
          return (
            <Pressable
              key={id}
              testID={`jump-tab-${id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setTab(id)}
              style={{
                flex: 1,
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 8,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: selected ? tokens.primary : tokens.iconMuted,
                backgroundColor: selected ? tokens.primary : tokens.surface,
              }}
            >
              <AppText font="sansSemiBold" color={selected ? tokens.onPrimary : tokens.textPrimary}>
                {t(labelKey)}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {tab === 'surah'
        ? surahs.map((surah) => (
            <JumpRow
              key={surah.id}
              testID={`jump-surah-${surah.id}`}
              title={`${surah.id}. ${surah.nameLatin}`}
              detail={t('quran.ayahCount', { count: surah.ayahCount })}
              current={surah.id === currentSurahId}
              onPress={() => onJumpToSurah(surah.id)}
            />
          ))
        : null}

      {tab === 'juz'
        ? juzStarts.map((start) => (
            <JumpRow
              key={start.juz}
              testID={`jump-juz-${start.juz}`}
              title={t('quran.mushaf.juzLabel', { juz: start.juz })}
              detail={`${t('quran.lastRead.ayahRef', {
                surah: surahs.find((s) => s.id === start.surahId)?.nameLatin ?? start.surahId,
                ayah: start.ayahNumber,
              })} · ${t('quran.mushaf.pageBadge', { page: start.page })}`}
              current={start.juz === currentJuz}
              onPress={() => onJumpToJuz(start)}
            />
          ))
        : null}

      {tab === 'page' ? (
        <View style={{ gap: 8 }}>
          <AppText font="sansSemiBold">{t('quran.mushaf.pageInputLabel')}</AppText>
          <TextInput
            testID="jump-page-input"
            value={pageInput}
            onChangeText={(value) => {
              setPageInput(value);
              setInvalid(false);
            }}
            onSubmitEditing={submitPage}
            keyboardType="number-pad"
            returnKeyType="go"
            selectTextOnFocus
            placeholder={t('quran.mushaf.pageInputPlaceholder')}
            placeholderTextColor={tokens.textSecondary}
            accessibilityLabel={t('quran.mushaf.pageInputLabel')}
            maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
            style={{
              minHeight: 48,
              fontFamily: FONT_FAMILIES.sansRegular,
              fontSize: 16,
              color: tokens.textPrimary,
              borderWidth: 1,
              borderColor: invalid ? tokens.errorText : tokens.iconMuted,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          />
          {invalid ? (
            <AppText
              testID="jump-page-error"
              size={13}
              lineHeight={18}
              color={tokens.errorText}
              accessibilityLiveRegion="polite"
            >
              {t('quran.mushaf.pageInputInvalid')}
            </AppText>
          ) : null}
          <ActionButton
            testID="jump-page-go"
            variant="primary"
            label={t('quran.mushaf.goToPage')}
            onPress={submitPage}
          />
        </View>
      ) : null}
    </View>
  );
}
