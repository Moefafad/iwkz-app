import { FlashList, type FlashListRef, type ViewToken } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertTriangle, ChevronLeft, SlidersHorizontal, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAllJuzStarts,
  getAyahsByPage,
  getAyahsBySurah,
  getPageStartForSurah,
  getSurahById,
  getSurahLocalizedMeaning,
  makeAyahKey,
  useQuranStore,
  useTrackerDayRefresh,
  type Ayah,
  type JuzStart,
  type Surah,
} from '@/features/quran';
import { AyahActionSheet } from '@/features/quran/components/AyahActionSheet';
import { AyahCard } from '@/features/quran/components/AyahCard';
import { JumpSheet } from '@/features/quran/components/JumpSheet';
import { MushafPageView } from '@/features/quran/components/MushafPageView';
import { ReadingOptionsSheet } from '@/features/quran/components/ReadingOptionsSheet';
import { MUSHAF_MAX_PAGE, MUSHAF_MIN_PAGE, clampMushafPage } from '@/features/quran/mushafLayout';
import { useSettingsStore } from '@/features/settings/store';
import type { QuranTranslation } from '@/features/settings/types';
import { ActionButton, AppText, Card, IconButton, useAppTheme } from '@/shared/components';
import { ARABIC_PRESETS, ARABIC_TEXT_BASE_STYLE } from '@/shared/theme';

const MAX_SCROLL_ATTEMPTS = 3;
const SCROLL_RETRY_DELAY_MS = 80;
const POST_LOAD_SETTLE_MS = 120;
// Coverage of the viewport, not of the item: a long ayah may never be half visible.
const VIEWABILITY_CONFIG = { viewAreaCoveragePercentThreshold: 20 };
const NO_AYAHS: Ayah[] = [];

function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

function withoutPage(pages: ReadonlySet<number>, page: number): ReadonlySet<number> {
  if (!pages.has(page)) return pages;
  const next = new Set(pages);
  next.delete(page);
  return next;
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
  const effectiveTranslation: QuranTranslation = quranTranslation === 'none' ? 'none' : locale;
  const quranFontSize = useSettingsStore((s) => s.quranFontSize);

  const bookmarkKeys = useQuranStore((s) => s.bookmarkKeys);
  const bookmarks = useQuranStore((s) => s.bookmarks);
  const readingProgress = useQuranStore((s) => s.readingProgress);
  const mutationError = useQuranStore((s) => s.mutationError);
  const hydrate = useQuranStore((s) => s.hydrate);
  const clearMutationError = useQuranStore((s) => s.clearMutationError);
  const readerMode = useSettingsStore((s) => s.quranReaderMode);
  const surahs = useQuranStore((s) => s.surahs);
  const storeStatus = useQuranStore((s) => s.status);
  const retryHydrate = useQuranStore((s) => s.retry);
  const todayPages = useQuranStore((s) => s.trackerSummary.todayPages);
  const togglePageCompleted = useQuranStore((s) => s.togglePageCompleted);
  useTrackerDayRefresh();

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

  // Page and scroll positions belong to one route; new params start over.
  const routeKey = `${validSurahId}:${targetAyah ?? ''}`;
  const [mushafAt, setMushafAt] = useState<{ routeKey: string; page: number; juzAnchor?: JuzStart } | null>(null);
  const [returnTo, setReturnTo] = useState<{ routeKey: string; ayahNumber: number } | null>(null);
  const [listSession, setListSession] = useState(0);
  const [visibleAt, setVisibleAt] = useState<Pick<Ayah, 'surahId' | 'page' | 'juz'> | null>(null);
  const visibleAyahRef = useRef<Ayah | null>(null);
  const [pages, setPages] = useState<Record<number, Ayah[]>>({});
  const pageRequestsRef = useRef(new Map<number, Promise<Ayah[]>>());
  // Per page, so a late rejection cannot hide another page's retry.
  const [failedPages, setFailedPages] = useState<ReadonlySet<number>>(() => new Set());
  // The card the reader left from, for when the Mushaf page cannot be read.
  const cardAyahRef = useRef<{ routeKey: string; ayah: Ayah } | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Bumped by every navigation so a slower earlier lookup cannot win.
  const navigationRef = useRef(0);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [juzStarts, setJuzStarts] = useState<JuzStart[]>([]);

  const isCurrentLoaded = validSurahId !== null && loaded?.surahId === validSurahId;
  const loading = validSurahId !== null && !isCurrentLoaded;
  const surah = isCurrentLoaded ? loaded.surah : null;
  const ayahs = useMemo(
    () => (isCurrentLoaded && loaded ? loaded.ayahs : []),
    [isCurrentLoaded, loaded],
  );
  const loadFailed = isCurrentLoaded ? loaded.failed : false;

  const scrollAyah = returnTo?.routeKey === routeKey ? returnTo.ayahNumber : targetAyah;
  const targetIndex = useMemo(() => {
    if (!scrollAyah || ayahs.length === 0) return null;
    const idx = ayahs.findIndex((item) => item.ayahNumber === scrollAyah);
    return idx >= 0 ? idx : null;
  }, [scrollAyah, ayahs]);

  const anchorAyah = ayahs[targetIndex ?? 0];
  const currentMushaf = mushafAt?.routeKey === routeKey ? mushafAt : null;
  const activePage = currentMushaf?.page ?? anchorAyah?.page ?? null;
  const juzAnchor = currentMushaf?.juzAnchor;
  const showMushaf = readerMode === 'mushaf' && activePage !== null;
  const pageAyahs = activePage !== null ? pages[activePage] : undefined;

  const surahById = useMemo(() => {
    const map = new Map(surahs.map((item) => [item.id, item]));
    if (surah && !map.has(surah.id)) map.set(surah.id, surah);
    return map;
  }, [surahs, surah]);

  const loadPage = useCallback((page: number) => {
    let request = pageRequestsRef.current.get(page);
    if (!request) {
      request = getAyahsByPage(page)
        .then((rows) => {
          if (rows.length === 0) throw new Error(`Mushaf page ${page} has no ayahs`);
          setPages((current) => ({ ...current, [page]: rows }));
          setFailedPages((current) => withoutPage(current, page));
          return rows;
        })
        .catch((error: unknown) => {
          pageRequestsRef.current.delete(page);
          throw error;
        });
      pageRequestsRef.current.set(page, request);
    }
    return request;
  }, [setFailedPages]);

  useEffect(() => {
    if (!showMushaf || activePage === null) return;
    loadPage(activePage).catch(() =>
      setFailedPages((current) => new Set(current).add(activePage)),
    );
    for (const neighbor of [activePage - 1, activePage + 1]) {
      if (neighbor >= MUSHAF_MIN_PAGE && neighbor <= MUSHAF_MAX_PAGE) {
        loadPage(neighbor).catch(() => {});
      }
    }
  }, [showMushaf, activePage, loadAttempt, loadPage]);

  useEffect(() => {
    if (!jumpOpen || juzStarts.length > 0) return;
    getAllJuzStarts()
      .then(setJuzStarts)
      .catch(() => {});
  }, [jumpOpen, juzStarts.length]);

  const showInCards = useCallback(
    ({ surahId: nextSurahId, ayahNumber }: Pick<Ayah, 'surahId' | 'ayahNumber'>) => {
      visibleAyahRef.current = null;
      setVisibleAt(null);
      if (nextSurahId !== validSurahId) {
        router.replace({
          pathname: '/quran/[surahId]',
          params: { surahId: String(nextSurahId), ayah: String(ayahNumber) },
        });
        return;
      }
      setReturnTo({ routeKey, ayahNumber });
      setListSession((session) => session + 1);
    },
    [validSurahId, routeKey, router],
  );

  const showPageInCards = useCallback(
    (page: number, fallback?: Ayah) => {
      const navigation = ++navigationRef.current;
      const apply = (ayah: Ayah | undefined) => {
        if (navigation === navigationRef.current && ayah) showInCards(ayah);
      };
      const cached = pages[page];
      if (cached) apply(cached[0]);
      else
        loadPage(page).then(
          (rows) => apply(rows[0]),
          () => apply(fallback),
        );
    },
    [pages, loadPage, showInCards],
  );

  const showMushafPage = useCallback(
    (page: number, anchor?: JuzStart) => {
      navigationRef.current += 1;
      setMushafAt({ routeKey, page: clampMushafPage(page), juzAnchor: anchor });
    },
    [routeKey],
  );

  // A store subscription runs on the switch itself, before the other view renders.
  useEffect(
    () =>
      useSettingsStore.subscribe((state, previous) => {
        if (state.quranReaderMode === previous.quranReaderMode) return;
        navigationRef.current += 1;
        if (state.quranReaderMode === 'mushaf') {
          const visible = visibleAyahRef.current;
          const current = visible?.surahId === validSurahId ? visible : anchorAyah;
          if (!current) return;
          cardAyahRef.current = { routeKey, ayah: current };
          showMushafPage(current.page);
        } else if (juzAnchor) {
          showInCards(juzAnchor);
        } else if (activePage !== null) {
          const saved = cardAyahRef.current;
          showPageInCards(activePage, saved?.routeKey === routeKey ? saved.ayah : anchorAyah);
        }
      }),
    [validSurahId, routeKey, anchorAyah, activePage, juzAnchor, showInCards, showMushafPage, showPageInCards],
  );

  // Leaving the reader, or new route params, abandons any lookup still pending.
  useEffect(
    () => () => {
      navigationRef.current += 1;
    },
    [routeKey],
  );

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<Ayah>[] }) => {
      const top = viewableItems.find((token) => token.isViewable)?.item;
      if (!top) return;
      visibleAyahRef.current = top;
      setVisibleAt((current) =>
        current?.surahId === top.surahId && current.page === top.page && current.juz === top.juz
          ? current
          : { surahId: top.surahId, page: top.page, juz: top.juz },
      );
    },
    [],
  );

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
    if (readerMode !== 'cards' || loading || !surah || scrollAyah === null || targetIndex === null) {
      return;
    }
    const scrollKey = `${surah.id}:${scrollAyah}:${listSession}`;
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
  }, [readerMode, loading, surah, scrollAyah, targetIndex, listSession, listLoadedKey]);

  const bookmarkNotes = useMemo(
    () => new Map(bookmarks.map((b) => [makeAyahKey(b.surahId, b.ayahNumber), b.note])),
    [bookmarks],
  );

  const navigateSurah = useCallback(
    (nextId: number) => {
      navigationRef.current += 1;
      router.replace({
        pathname: '/quran/[surahId]',
        params: { surahId: String(nextId) },
      });
    },
    [router],
  );

  const optionsBadge =
    effectiveTranslation === 'none'
      ? t('quran.reader.arabicOnlyBadge')
      : locale.toUpperCase();

  const pageSurah = showMushaf ? surahById.get(pageAyahs?.[0]?.surahId ?? 0) : undefined;
  const headerSurah = pageSurah ?? surah;
  const visible = visibleAt?.surahId === validSurahId ? visibleAt : null;
  const currentPage = showMushaf ? activePage : (visible?.page ?? anchorAyah?.page ?? null);
  const currentJuz = (showMushaf ? (juzAnchor ?? pageAyahs?.[0]) : (visible ?? anchorAyah))?.juz ?? 1;
  const highlightedAyah = actionAyah ?? juzAnchor;

  const goBack = () => {
    // The screen stays mounted while it animates out.
    navigationRef.current += 1;
    router.back();
  };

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
        onPress={goBack}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText
          testID="reader-header-title"
          font="lexendSemiBold"
          size={16}
          lineHeight={22}
          numberOfLines={2}
        >
          {headerSurah ? headerSurah.nameLatin : t('quran.title')}
        </AppText>
        {headerSurah ? (
          <AppText
            testID="reader-header-sub"
            size={12}
            lineHeight={16}
            color={tokens.textSecondary}
            numberOfLines={1}
          >
            {t('quran.reader.headerSub', {
              surahId: headerSurah.id,
              count: headerSurah.ayahCount,
            })}
          </AppText>
        ) : null}
      </View>
      {surah && currentPage !== null ? (
        <Pressable
          testID="reader-page-badge"
          accessibilityRole="button"
          accessibilityLabel={t('quran.mushaf.pageBadge', { page: currentPage })}
          accessibilityHint={t('quran.mushaf.jumpTitle')}
          onPress={() => setJumpOpen(true)}
          android_ripple={{ color: tokens.border }}
          style={{
            minWidth: 48,
            minHeight: 48,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 8,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tokens.iconMuted,
            backgroundColor: tokens.surface,
          }}
        >
          <AppText font="sansSemiBold" size={12} lineHeight={16}>
            {t('quran.mushaf.pageBadge', { page: currentPage })}
          </AppText>
        </Pressable>
      ) : null}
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
          borderColor: tokens.iconMuted,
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
            <ActionButton label={t('common.back')} onPress={goBack} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const preset = ARABIC_PRESETS[quranFontSize];
  const meaning = getSurahLocalizedMeaning(surah, locale);
  const revelation = t(`quran.revelation.${surah.revelationType}`);
  const missingSurahInfo = pageAyahs?.some((item) => !surahById.has(item.surahId)) ?? false;
  // Once hydration has settled, names that are still missing will not arrive by waiting.
  const surahInfoLost = missingSurahInfo && (storeStatus === 'ready' || storeStatus === 'error');
  const pageFailed =
    surahInfoLost || (!pageAyahs && activePage !== null && failedPages.has(activePage));

  const retryPage = () => {
    if (surahInfoLost) void retryHydrate();
    if (activePage !== null) setFailedPages((current) => withoutPage(current, activePage));
    setLoadAttempt((attempt) => attempt + 1);
  };

  const jumpToJuz = (start: JuzStart) => {
    setJumpOpen(false);
    if (readerMode === 'mushaf') {
      showMushafPage(start.page, start);
    } else {
      navigationRef.current += 1;
      showInCards(start);
    }
  };

  const jumpToPage = (page: number) => {
    setJumpOpen(false);
    if (readerMode === 'mushaf' && page === activePage) {
      navigationRef.current += 1;
    } else if (readerMode === 'mushaf') {
      showMushafPage(page);
    } else {
      showPageInCards(page);
    }
  };

  const jumpToSurah = (nextSurahId: number) => {
    setJumpOpen(false);
    const navigation = ++navigationRef.current;
    if (readerMode === 'mushaf') {
      getPageStartForSurah(nextSurahId)
        .then((page) => {
          if (page !== null && navigation === navigationRef.current) showMushafPage(page);
        })
        .catch(() => {});
    } else if (nextSurahId === surah.id) {
      showInCards({ surahId: nextSurahId, ayahNumber: 1 });
    } else {
      navigateSurah(nextSurahId);
    }
  };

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
        {showMushaf ? (
          pageFailed ? (
            <View style={{ flex: 1, padding: 16, justifyContent: 'center' }}>
              <Card style={{ gap: 12 }}>
                <AppText font="lexendSemiBold" size={16} lineHeight={22}>
                  {t('quran.loadError')}
                </AppText>
                <ActionButton testID="mushaf-retry" label={t('common.retry')} onPress={retryPage} />
              </Card>
            </View>
          ) : (
            <MushafPageView
              page={activePage}
              ayahs={pageAyahs ?? NO_AYAHS}
              surahById={surahById}
              fontSize={quranFontSize}
              isPageCompletedToday={todayPages.includes(activePage)}
              selectedAyahKey={
                highlightedAyah ? makeAyahKey(highlightedAyah.surahId, highlightedAyah.ayahNumber) : null
              }
              onPressAyah={setActionAyah}
              onChangePage={showMushafPage}
              onTogglePageCompleted={(page, firstAyah) => {
                // A failed write surfaces through the mutationError banner.
                togglePageCompleted(page, firstAyah).catch(() => {});
              }}
            />
          )
        ) : (
          <FlashList<Ayah>
            key={surah.id}
            testID="reader-ayah-list"
            ref={listRef}
            data={ayahs}
            keyExtractor={(item) => `${item.surahId}:${item.ayahNumber}`}
            onViewableItemsChanged={handleViewableItemsChanged}
            viewabilityConfig={VIEWABILITY_CONFIG}
            onLoad={() => setListLoadedKey(`${surah.id}:${scrollAyah ?? 0}:${listSession}`)}
            onScrollBeginDrag={() => {
              userDraggedRef.current = true;
            }}
            extraData={{
              effectiveTranslation,
              locale,
              quranFontSize,
              bookmarkKeys,
              bookmarkNotes,
              readingProgress,
            }}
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
                translation={effectiveTranslation}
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
        )}
      </View>

      <ReadingOptionsSheet visible={optionsOpen} onClose={() => setOptionsOpen(false)} />
      <JumpSheet
        visible={jumpOpen}
        currentSurahId={showMushaf ? (juzAnchor?.surahId ?? headerSurah?.id ?? surah.id) : surah.id}
        currentJuz={currentJuz}
        currentPage={currentPage ?? MUSHAF_MIN_PAGE}
        surahs={[...surahById.values()]}
        juzStarts={juzStarts}
        onJumpToJuz={jumpToJuz}
        onJumpToPage={jumpToPage}
        onJumpToSurah={jumpToSurah}
        onClose={() => setJumpOpen(false)}
      />
      <AyahActionSheet
        ayah={actionAyah}
        surahNameLatin={surahById.get(actionAyah?.surahId ?? 0)?.nameLatin ?? surah.nameLatin}
        translation={effectiveTranslation}
        onClose={() => setActionAyah(null)}
      />
    </SafeAreaView>
  );
}
