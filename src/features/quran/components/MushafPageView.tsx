import { Check, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { QuranFontSize } from '@/features/settings/types';
import { AppText, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

import { getAyahDisplayText } from '../bismillah';
import {
  MUSHAF_MAX_PAGE,
  MUSHAF_MIN_PAGE,
  groupPageAyahsBySurah,
  resolveRtlSwipePage,
  toArabicIndicDigits,
} from '../mushafLayout';
import type { Ayah, Surah } from '../types';
import { makeAyahKey } from '../userQuranRepository';

const PAGE_FADE_MS = 180;

export interface MushafPageViewProps {
  page: number;
  ayahs: readonly Ayah[];
  surahById: ReadonlyMap<number, Surah>;
  fontSize: QuranFontSize;
  isPageCompletedToday: boolean;
  selectedAyahKey: string | null;
  onPressAyah: (ayah: Ayah) => void;
  onChangePage: (nextPage: number) => void;
  onTogglePageCompleted: (page: number, firstAyah: Ayah) => void;
}

function FooterButton({
  testID,
  label,
  onPress,
  filled = false,
  disabled = false,
  icon: Icon,
}: {
  testID: string;
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
}) {
  const { tokens } = useAppTheme();
  const [pressed, setPressed] = useState(false);

  let background = filled ? tokens.primary : tokens.surface;
  if (pressed) background = filled ? tokens.primaryPressed : tokens.surfaceElevated;
  let border = filled ? background : tokens.iconMuted;
  let color = filled ? tokens.onPrimary : tokens.textPrimary;
  if (disabled) {
    background = tokens.disabledBg;
    border = tokens.disabledBg;
    color = tokens.disabledText;
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        minHeight: 48,
        minWidth: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: border,
        backgroundColor: background,
      }}
    >
      {Icon ? <Icon size={16} color={color} strokeWidth={1.75} /> : null}
      <AppText font="sansSemiBold" color={color} style={{ flexShrink: 1, textAlign: 'center' }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function MushafPageView({
  page,
  ayahs,
  surahById,
  fontSize,
  isPageCompletedToday,
  selectedAyahKey,
  onPressAyah,
  onChangePage,
  onTogglePageCompleted,
}: MushafPageViewProps) {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  // Never show a partial page: wait until every surah on it has its metadata.
  const ready = ayahs.length > 0 && ayahs.every((ayah) => surahById.has(ayah.surahId));
  const segments = ready ? groupPageAyahsBySurah(ayahs, surahById) : [];
  const firstAyah = ready ? ayahs[0] : undefined;
  const preset = ARABIC_PRESETS[fontSize];

  useEffect(() => {
    if (reducedMotion) {
      opacity.set(1);
      return;
    }
    opacity.set(0);
    opacity.set(withTiming(1, { duration: PAGE_FADE_MS }));
  }, [page, reducedMotion, opacity]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  // Vertical drags fail the pan early so long pages keep scrolling.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-24, 24])
        .failOffsetY([-18, 18])
        .onEnd((event, success) => {
          if (!success) return;
          const nextPage = resolveRtlSwipePage(page, event.translationX, event.velocityX);
          if (nextPage !== page) onChangePage(nextPage);
        }),
    [page, onChangePage],
  );

  return (
    <View style={{ flex: 1 }}>
      <GestureDetector gesture={pan}>
        <Animated.View
          testID="mushaf-gesture-target"
          collapsable={false}
          style={[{ flex: 1 }, fadeStyle]}
        >
          {ready ? (
            <ScrollView
              key={page}
              contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}
            >
              {segments.map(({ surah, showSurahHeader, bismillahText, ayahs: surahAyahs }) => (
                <View key={surah.id} style={{ gap: 8 }}>
                  {showSurahHeader ? (
                    <View
                      testID={`mushaf-surah-header-${surah.id}`}
                      accessibilityRole="header"
                      style={{
                        alignItems: 'center',
                        paddingVertical: 4,
                        paddingHorizontal: 16,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: tokens.border,
                        backgroundColor: tokens.primarySubtle,
                      }}
                    >
                      <Text
                        allowFontScaling={false}
                        style={[
                          ARABIC_TEXT_BASE_STYLE,
                          {
                            fontSize: 28,
                            lineHeight: 60,
                            paddingVertical: 8,
                            textAlign: 'center',
                            color: tokens.primaryTextOnSubtle,
                          },
                        ]}
                      >
                        {surah.nameAr}
                      </Text>
                      <AppText size={12} lineHeight={16} color={tokens.primaryTextOnSubtle}>
                        {surah.nameLatin}
                      </AppText>
                    </View>
                  ) : null}
                  {bismillahText ? (
                    <Text
                      testID={`mushaf-bismillah-${surah.id}`}
                      allowFontScaling={false}
                      style={[
                        ARABIC_TEXT_BASE_STYLE,
                        preset,
                        { textAlign: 'center', color: tokens.textPrimary },
                      ]}
                    >
                      {bismillahText}
                    </Text>
                  ) : null}
                  {/* Android hit-tests nested Text spans: verify tap accuracy on long
                      Juz 1 and Juz 30 pages during device QA. */}
                  <Text
                    testID={`mushaf-text-${surah.id}`}
                    allowFontScaling={false}
                    style={[ARABIC_TEXT_BASE_STYLE, preset, { color: tokens.textPrimary }]}
                  >
                    {surahAyahs.map((ayah) => {
                      const selected = selectedAyahKey === makeAyahKey(ayah.surahId, ayah.ayahNumber);
                      return (
                        <Text
                          key={ayah.ayahNumber}
                          testID={`mushaf-ayah-${ayah.surahId}-${ayah.ayahNumber}`}
                          allowFontScaling={false}
                          accessibilityState={selected ? { selected } : undefined}
                          onPress={() => onPressAyah(ayah)}
                          style={
                            selected
                              ? {
                                  backgroundColor: tokens.primarySubtle,
                                  color: tokens.primaryTextOnSubtle,
                                }
                              : undefined
                          }
                        >
                          {`${getAyahDisplayText(ayah.textUthmani, ayah.bismillahPrefixLen)} ﴿${toArabicIndicDigits(ayah.ayahNumber)}﴾ `}
                        </Text>
                      );
                    })}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <ActivityIndicator size="large" color={tokens.primary} />
              <AppText color={tokens.textSecondary}>{t('quran.mushaf.loadingPage')}</AppText>
            </View>
          )}
        </Animated.View>
      </GestureDetector>

      <View
        style={{
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderTopWidth: 1,
          borderTopColor: tokens.border,
        }}
      >
        {/* Next sits on the left: an Arabic book moves forward leftwards. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <FooterButton
              testID="mushaf-next-page"
              label={t('quran.mushaf.nextPage')}
              disabled={page >= MUSHAF_MAX_PAGE}
              onPress={() => onChangePage(page + 1)}
            />
          </View>
          <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
            {t('quran.mushaf.pageFooter', { page, total: MUSHAF_MAX_PAGE })}
          </AppText>
          <View style={{ flex: 1 }}>
            <FooterButton
              testID="mushaf-prev-page"
              label={t('quran.mushaf.prevPage')}
              disabled={page <= MUSHAF_MIN_PAGE}
              onPress={() => onChangePage(page - 1)}
            />
          </View>
        </View>
        <FooterButton
          testID="mushaf-mark-page-done"
          filled={!isPageCompletedToday}
          icon={isPageCompletedToday ? Check : undefined}
          label={t(isPageCompletedToday ? 'quran.mushaf.pageDone' : 'quran.mushaf.markPageDone', {
            page,
          })}
          disabled={!firstAyah}
          onPress={() => {
            if (firstAyah) onTogglePageCompleted(page, firstAyah);
          }}
        />
      </View>
    </View>
  );
}
