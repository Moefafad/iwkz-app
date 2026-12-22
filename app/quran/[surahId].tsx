import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertTriangle, ChevronLeft, SlidersHorizontal, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAyahsBySurah,
  getSurahById,
  getSurahLocalizedMeaning,
  makeAyahKey,
  resolveSearchLanguage,
  useQuranStore,
  type Ayah,
  type Surah,
} from '@/features/quran';
import { AyahActionSheet } from '@/features/quran/components/AyahActionSheet';
import { AyahCard } from '@/features/quran/components/AyahCard';
import { ReadingOptionsSheet } from '@/features/quran/components/ReadingOptionsSheet';
import { useSettingsStore } from '@/features/settings/store';
import { ActionButton, AppText, Card, IconButton, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

const MAX_SCROLL_ATTEMPTS = 3;
const SCROLL_RETRY_DELAY_MS = 80;
const POST_LOAD_SETTLE_MS = 120;

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

export default function QuranReaderScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ surahId?: string | string[]; ayah?: string | string[] }>();

  const surahId = parsePositiveInt(params.surahId);
  const validSurahId = surahId !== null && surahId <= 114 ? surahId : null;
  const targetAyah = parsePositiveInt(params.ayah);

  const locale = useSettingsStore((s) => s.locale);
  const quranTranslation = useSettingsStore((s) => s.quranTranslation);
  const quranFontSize = useSettingsStore((s) => s.quranFontSize);
  const meaningLang = resolveSearchLanguage(quranTranslation, locale);

  const bookmarkKeys = useQuranStore((s) => s.bookmarkKeys);
  const bookmarks = useQuranStore((s) => s.bookmarks);
  const readingProgress = useQuranStore((s) => s.readingProgress);
  const mutationError = useQuranStore((s) => s.mutationError);
  const hydrate = useQuranStore((s) => s.hydrate);
  const clearMutationError = useQuranStore((s) => s.clearMutationError);

  const [loaded, setLoaded] = useState<{
    surahId: number;
    surah: Surah | null;
    ayahs: Ayah[];
    failed: boolean;
  } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [actionAyah, setActionAyah] = useState<Ayah | null>(null);
  const [listLoadedKey, setListLoadedKey] = useState<string | null>(null);
  const listRef = useRef<FlashListRef<Ayah>>(null);
  const activeScrollKeyRef = useRef<string | null>(null);
  const initialScrolledRef = useRef<string | null>(null);
  const postLoadScrolledRef = useRef<string | null>(null);
  const userDraggedRef = useRef(false);

  const isCurrentLoaded = validSurahId !== null && loaded?.surahId === validSurahId;
  const loading = validSurahId !== null && !isCurrentLoaded;
  const surah = isCurrentLoaded ? loaded.surah : null;
  const ayahs = useMemo(
    () => (isCurrentLoaded && loaded ? loaded.ayahs : []),
    [isCurrentLoaded, loaded],
  );
  const loadFailed = isCurrentLoaded ? loaded.failed : false;

  const targetIndex = useMemo(() => {
    if (!targetAyah || ayahs.length === 0) return null;
    const idx = ayahs.findIndex((item) => item.ayahNumber === targetAyah);
    return idx >= 0 ? idx : null;
  }, [targetAyah, ayahs]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (validSurahId === null) {
      return;
    }

    let cancelled = false;
    const requestedSurahId = validSurahId;
    Promise.all([getSurahById(requestedSurahId), getAyahsBySurah(requestedSurahId)])
      .then(([loadedSurah, loadedAyahs]) => {
        if (cancelled) return;
        setLoaded({
          surahId: requestedSurahId,
          surah: loadedSurah,
          ayahs: loadedAyahs,
          failed: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded({
          surahId: requestedSurahId,
          surah: null,
          ayahs: [],
          failed: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [validSurahId]);

  useEffect(() => {
    if (loading || !surah || targetAyah === null || targetIndex === null) {
      return;
    }
    const scrollKey = `${surah.id}:${targetAyah}`;
    if (activeScrollKeyRef.current !== scrollKey) {
      activeScrollKeyRef.current = scrollKey;
      userDraggedRef.current = false;
      initialScrolledRef.current = null;
      postLoadScrolledRef.current = null;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    // Pass 1: immediate attempt with retry loop while initial layout mounts.
    if (initialScrolledRef.current !== scrollKey) {
      const attemptScroll = () => {
        if (cancelled || initialScrolledRef.current === scrollKey || userDraggedRef.current) {
          return;
        }
        attempts += 1;
        const ref = listRef.current;
        if (!ref) {
          if (attempts < MAX_SCROLL_ATTEMPTS) {
            timer = setTimeout(attemptScroll, SCROLL_RETRY_DELAY_MS);
          }
          return;
        }

        Promise.resolve()
          .then(() =>
            ref.scrollToIndex({
              index: targetIndex,
              animated: false,
              viewPosition: 0,
            }),
          )
          .then(() => {
            if (!cancelled) {
              initialScrolledRef.current = scrollKey;
            }
          })
          .catch(() => {
            if (!cancelled && attempts < MAX_SCROLL_ATTEMPTS) {
              timer = setTimeout(attemptScroll, SCROLL_RETRY_DELAY_MS);
            }
          });
      };

      timer = setTimeout(attemptScroll, 0);
    }

    // Pass 2 + 3: after FlashList v2 reports onLoad, re-center once heights settle.
    if (
      listLoadedKey === scrollKey &&
      postLoadScrolledRef.current !== scrollKey &&
      !userDraggedRef.current
    ) {
      postLoadScrolledRef.current = scrollKey;
      const ref = listRef.current;
      if (ref) {
        Promise.resolve()
          .then(() =>
            ref.scrollToIndex({
              index: targetIndex,
              animated: false,
              viewPosition: 0,
            }),
          )
          .then(() => {
            if (cancelled || userDraggedRef.current) return;
            settleTimer = setTimeout(() => {
              if (cancelled || userDraggedRef.current) return;
              const settledRef = listRef.current;
              if (!settledRef) return;
              Promise.resolve()
                .then(() =>
                  settledRef.scrollToIndex({
                    index: targetIndex,
                    animated: false,
                    viewPosition: 0,
                  }),
                )
                .catch(() => {});
            }, POST_LOAD_SETTLE_MS);
          })
          .catch(() => {});
      }
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [loading, surah, targetAyah, targetIndex, listLoadedKey]);

  const bookmarkNotes = useMemo(
    () => new Map(bookmarks.map((b) => [makeAyahKey(b.surahId, b.ayahNumber), b.note])),
    [bookmarks],
  );

  const navigateSurah = useCallback(
    (nextId: number) => {
      router.replace({
        pathname: '/quran/[surahId]',
        params: { surahId: String(nextId) },
      });
    },
    [router],
  );

  const optionsBadge =
    quranTranslation === 'none'
      ? t('quran.reader.arabicOnlyBadge')
      : quranTranslation.toUpperCase();

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: tokens.border,
        backgroundColor: tokens.background,
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
      }}
    >
      <IconButton
        icon={ChevronLeft}
        accessibilityLabel={t('common.back')}
        onPress={() => router.back()}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText
          testID="reader-header-title"
          font="lexendSemiBold"
          size={16}
          lineHeight={22}
          numberOfLines={2}
        >
          {surah ? surah.nameLatin : t('quran.title')}
        </AppText>
        {surah ? (
          <AppText
            testID="reader-header-sub"
            size={12}
            lineHeight={16}
            color={tokens.textSecondary}
            numberOfLines={1}
          >
            {t('quran.reader.headerSub', { surahId: surah.id, count: surah.ayahCount })}
          </AppText>
        ) : null}
      </View>
      <Pressable
        testID="reading-options-button"
        accessibilityRole="button"
        accessibilityLabel={t('quran.reader.optionsA11y')}
        onPress={() => setOptionsOpen(true)}
        android_ripple={{ color: tokens.border }}
        style={{
          minWidth: 48,
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingHorizontal: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: tokens.border,
          backgroundColor: tokens.surface,
        }}
      >
        <SlidersHorizontal size={18} color={tokens.textPrimary} strokeWidth={1.75} />
        <AppText font="sansSemiBold" size={12} lineHeight={16} color={tokens.textPrimary}>
          {optionsBadge}
        </AppText>
      </Pressable>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <ActivityIndicator size="large" color={tokens.primary} />
          <AppText color={tokens.textSecondary}>{t('quran.loading')}</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (validSurahId === null || loadFailed || !surah) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
        {header}
        <View
          style={{
            flex: 1,
            padding: 16,
            justifyContent: 'center',
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
          }}
        >
          <Card style={{ gap: 12 }}>
            <AppText font="lexendSemiBold" size={16} lineHeight={22}>
              {loadFailed ? t('quran.loadError') : t('quran.reader.invalidSurah')}
            </AppText>
            <ActionButton label={t('common.back')} onPress={() => router.back()} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const preset = ARABIC_PRESETS[quranFontSize];
  const meaning = getSurahLocalizedMeaning(surah, meaningLang);
  const revelation = t(`quran.revelation.${surah.revelationType}`);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: tokens.background }}>
      {header}
      {mutationError ? (
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 8,
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
          }}
        >
          <Card
            testID="reader-mutation-error"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: tokens.errorSubtle,
              borderColor: tokens.errorText,
              paddingVertical: 10,
            }}
          >
            <AlertTriangle size={18} color={tokens.errorText} strokeWidth={1.75} />
            <AppText size={13} lineHeight={18} color={tokens.errorText} style={{ flex: 1 }}>
              {t('quran.errors.saveFailed')}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={clearMutationError}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={18} color={tokens.errorText} strokeWidth={1.75} />
            </Pressable>
          </Card>
        </View>
      ) : null}

      <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <FlashList<Ayah>
          key={surah.id}
          ref={listRef}
          data={ayahs}
          keyExtractor={(item) => `${item.surahId}:${item.ayahNumber}`}
          onLoad={() => setListLoadedKey(`${surah.id}:${targetAyah ?? 0}`)}
          onScrollBeginDrag={() => {
            userDraggedRef.current = true;
          }}
          extraData={{ quranTranslation, quranFontSize, bookmarkKeys, bookmarkNotes, readingProgress }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 32,
          }}
          ListHeaderComponent={
            <View style={{ gap: 12, paddingBottom: 12 }}>
              <Card style={{ alignItems: 'center', gap: 4 }}>
                <Text
                  allowFontScaling={false}
                  style={[
                    ARABIC_TEXT_BASE_STYLE,
                    { fontSize: 28, lineHeight: 60, textAlign: 'center', color: tokens.textPrimary },
                  ]}
                >
                  {surah.nameAr}
                </Text>
                <AppText font="lexendSemiBold" size={18} lineHeight={24} style={{ textAlign: 'center' }}>
                  {surah.nameLatin}
                </AppText>
                <AppText size={13} lineHeight={18} color={tokens.textSecondary} style={{ textAlign: 'center' }}>
                  {`${meaning} · ${revelation} · ${t('quran.ayahCount', { count: surah.ayahCount })}`}
                </AppText>
              </Card>

              {surah.hasStandaloneBismillah && surah.bismillahText ? (
                <View
                  testID="bismillah-banner"
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 16,
                    borderRadius: 16,
                    backgroundColor: tokens.primarySubtle,
                    borderWidth: 1,
                    borderColor: tokens.border,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      ARABIC_TEXT_BASE_STYLE,
                      preset,
                      { textAlign: 'center', color: tokens.primaryTextOnSubtle },
                    ]}
                  >
                    {surah.bismillahText}
                  </Text>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <AyahCard
              ayah={item}
              surahNameLatin={surah.nameLatin}
              translation={quranTranslation}
              fontSize={quranFontSize}
              isBookmarked={Boolean(bookmarkKeys[makeAyahKey(item.surahId, item.ayahNumber)])}
              isLastRead={
                readingProgress?.surahId === item.surahId &&
                readingProgress?.ayahNumber === item.ayahNumber
              }
              bookmarkNote={bookmarkNotes.get(makeAyahKey(item.surahId, item.ayahNumber))}
              onOpenActions={setActionAyah}
            />
          )}
          ListFooterComponent={
            <View
              style={{
                flexDirection: 'row',
                gap: 12,
                paddingTop: 20,
                paddingBottom: 24,
              }}
            >
              <View style={{ flex: 1 }}>
                <ActionButton
                  testID="prev-surah-button"
                  label={t('quran.reader.prevSurah')}
                  disabled={surah.id <= 1}
                  onPress={() => navigateSurah(surah.id - 1)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton
                  testID="next-surah-button"
                  label={t('quran.reader.nextSurah')}
                  disabled={surah.id >= 114}
                  onPress={() => navigateSurah(surah.id + 1)}
                />
              </View>
            </View>
          }
        />
      </View>

      <ReadingOptionsSheet visible={optionsOpen} onClose={() => setOptionsOpen(false)} />
      <AyahActionSheet
        ayah={actionAyah}
        surahNameLatin={surah.nameLatin}
        translation={quranTranslation}
        onClose={() => setActionAyah(null)}
      />
    </SafeAreaView>
  );
}
