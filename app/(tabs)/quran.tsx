import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  BookMarked,
  Bookmark,
  ChevronRight,
  Pencil,
  Search,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAyahTranslationText,
  getAyahsByKeys,
  getTopicTitle,
  makeAyahKey,
  resolveSearchLanguage,
  searchAyahsFtsPage,
  searchSurahsLocal,
  searchTopicsLocal,
  useQuranStore,
  useTrackerDayRefresh,
  type Ayah,
  type QuranSearchHit,
  type QuranTopic,
  type Surah,
} from '@/features/quran';
import { AyahActionSheet } from '@/features/quran/components/AyahActionSheet';
import { QuranTrackerCard } from '@/features/quran/components/QuranTrackerCard';
import { ShareStreakSheet } from '@/features/quran/components/ShareStreakSheet';
import { SurahRow } from '@/features/quran/components/SurahRow';
import { useSettingsStore } from '@/features/settings/store';
import { ActionButton, AppText, Badge, Card, useAppTheme } from '@/shared/components';
import {
  ARABIC_PRESETS,
  ARABIC_TEXT_BASE_STYLE,
  FONT_FAMILIES,
  MAX_FONT_SIZE_MULTIPLIER,
} from '@/shared/theme';

type SegmentMode = 'surahs' | 'bookmarks';

type SearchListItem =
  | { kind: 'header'; id: string; label: string }
  | { kind: 'topic'; id: string; topic: QuranTopic }
  | { kind: 'surah'; id: string; surah: Surah }
  | { kind: 'ayah'; id: string; hit: QuranSearchHit };

interface BookmarkItem {
  ayah: Ayah;
  surahNameLatin: string;
  surahNameAr: string;
  note: string | null;
}

interface SearchState {
  key: string;
  hits: QuranSearchHit[];
  totalCount: number;
  hasMore: boolean;
  failed: boolean;
  expandedTerms: string[];
}

interface BookmarkLoadState {
  key: string;
  ayahs: Map<string, Ayah>;
  failed: boolean;
}

const SEARCH_DEBOUNCE_MS = 150;
const SEARCH_PAGE_SIZE = 50;

export default function QuranScreen() {
  const { t } = useTranslation();
  const { tokens } = useAppTheme();
  const router = useRouter();

  const locale = useSettingsStore((s) => s.locale);
  const quranTranslation = useSettingsStore((s) => s.quranTranslation);
  const quranTrackerEnabled = useSettingsStore((s) => s.quranTrackerEnabled);
  const quranFontSize = useSettingsStore((s) => s.quranFontSize);
  useTrackerDayRefresh();
  const trackerSummary = useQuranStore((s) => s.trackerSummary);
  const activeLang = resolveSearchLanguage(quranTranslation, locale);

  const status = useQuranStore((s) => s.status);
  const surahs = useQuranStore((s) => s.surahs);
  const bookmarks = useQuranStore((s) => s.bookmarks);
  const readingProgress = useQuranStore((s) => s.readingProgress);
  const topics = useQuranStore((s) => s.topics);
  const mutationError = useQuranStore((s) => s.mutationError);
  const hydrate = useQuranStore((s) => s.hydrate);
  const retry = useQuranStore((s) => s.retry);
  const removeBookmark = useQuranStore((s) => s.removeBookmark);
  const clearMutationError = useQuranStore((s) => s.clearMutationError);

  const [segment, setSegment] = useState<SegmentMode>('surahs');
  const [query, setQuery] = useState('');
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchState, setSearchState] = useState<SearchState>({
    key: '',
    hits: [],
    totalCount: 0,
    hasMore: false,
    failed: false,
    expandedTerms: [],
  });
  const [editing, setEditing] = useState<{ ayah: Ayah; surahNameLatin: string } | null>(null);
  const [bookmarksRetryNonce, setBookmarksRetryNonce] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [bookmarkLoadState, setBookmarkLoadState] = useState<BookmarkLoadState>({
    key: '',
    ayahs: new Map(),
    failed: false,
  });
  const searchSeqRef = useRef(0);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const trimmedQuery = query.trim();
  const searchKey = `${activeLang}|${trimmedQuery}|${searchRetryNonce}`;

  const surahById = useMemo(() => {
    const map = new Map<number, Surah>();
    for (const s of surahs) {
      map.set(s.id, s);
    }
    return map;
  }, [surahs]);

  const matchingSurahs = useMemo(
    () => (trimmedQuery ? searchSurahsLocal(surahs, trimmedQuery) : surahs),
    [surahs, trimmedQuery],
  );

  const featuredTopics = useMemo(() => topics.filter((topic) => topic.featured), [topics]);
  const matchingTopics = useMemo(
    () => (trimmedQuery ? searchTopicsLocal(topics, trimmedQuery) : []),
    [topics, trimmedQuery],
  );

  const searchMatchesCurrent = searchState.key === searchKey;
  const expandedTerms =
    trimmedQuery && searchMatchesCurrent ? searchState.expandedTerms : [];
  const ayahHits = useMemo(
    () => (trimmedQuery && searchMatchesCurrent ? searchState.hits : []),
    [trimmedQuery, searchMatchesCurrent, searchState.hits],
  );
  const searchTotalCount = searchMatchesCurrent ? searchState.totalCount : 0;
  const searchHasMore = searchMatchesCurrent && searchState.hasMore;
  const searchFailed = Boolean(trimmedQuery) && searchMatchesCurrent && searchState.failed;
  const isSearching = status === 'ready' && Boolean(trimmedQuery) && !searchMatchesCurrent;

  useEffect(() => {
    if (status !== 'ready' || !trimmedQuery) {
      searchSeqRef.current += 1;
      return;
    }

    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    const requestedKey = searchKey;
    const requestedQuery = trimmedQuery;
    const requestedLang = activeLang;

    const timer = setTimeout(() => {
      searchAyahsFtsPage(requestedQuery, requestedLang, {
        limit: SEARCH_PAGE_SIZE,
        offset: 0,
      })
        .then((page) => {
          if (searchSeqRef.current === seq) {
            setSearchState({
              key: requestedKey,
              hits: page.hits,
              totalCount: page.totalCount,
              hasMore: page.hasMore,
              failed: false,
              expandedTerms: page.expandedTerms,
            });
          }
        })
        .catch(() => {
          if (searchSeqRef.current === seq) {
            setSearchState({
              key: requestedKey,
              hits: [],
              totalCount: 0,
              hasMore: false,
              failed: true,
              expandedTerms: [],
            });
          }
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [status, trimmedQuery, activeLang, searchKey]);

  const handleLoadMoreSearch = useCallback(() => {
    if (!trimmedQuery || !searchHasMore || loadingMore || isSearching) {
      return;
    }
    const seq = searchSeqRef.current;
    const requestedKey = searchKey;
    const nextOffset = ayahHits.length;
    setLoadingMore(true);

    searchAyahsFtsPage(trimmedQuery, activeLang, {
      limit: SEARCH_PAGE_SIZE,
      offset: nextOffset,
    })
      .then((page) => {
        if (searchSeqRef.current === seq) {
          setSearchState((prev) => {
            if (prev.key !== requestedKey) return prev;
            const seen = new Set(prev.hits.map((h) => h.id));
            const merged = [...prev.hits];
            for (const hit of page.hits) {
              if (!seen.has(hit.id)) {
                merged.push(hit);
              }
            }
            return {
              key: requestedKey,
              hits: merged,
              totalCount: page.totalCount,
              hasMore: page.hasMore,
              failed: false,
              expandedTerms: page.expandedTerms,
            };
          });
        }
      })
      .catch(() => {
        if (searchSeqRef.current === seq) {
          setSearchState((prev) =>
            prev.key === requestedKey ? { ...prev, failed: true, hasMore: false } : prev,
          );
        }
      })
      .finally(() => {
        if (searchSeqRef.current === seq) {
          setLoadingMore(false);
        }
      });
  }, [trimmedQuery, searchHasMore, loadingMore, isSearching, searchKey, ayahHits.length, activeLang]);

  const bookmarkSignature = useMemo(
    () => bookmarks.map((b) => makeAyahKey(b.surahId, b.ayahNumber)).join(','),
    [bookmarks],
  );
  const bookmarkRequestKey = `${bookmarkSignature}|${bookmarksRetryNonce}`;

  useEffect(() => {
    if (status !== 'ready' || bookmarks.length === 0) {
      return;
    }
    let cancelled = false;
    const requestedKey = bookmarkRequestKey;

    getAyahsByKeys(bookmarks)
      .then((rows) => {
        if (cancelled) return;
        const map = new Map<string, Ayah>();
        for (const ayah of rows) {
          map.set(makeAyahKey(ayah.surahId, ayah.ayahNumber), ayah);
        }
        setBookmarkLoadState({ key: requestedKey, ayahs: map, failed: false });
      })
      .catch(() => {
        if (!cancelled) {
          setBookmarkLoadState({ key: requestedKey, ayahs: new Map(), failed: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [status, bookmarks, bookmarkRequestKey]);

  const bookmarksLoading =
    status === 'ready' && bookmarks.length > 0 && bookmarkLoadState.key !== bookmarkRequestKey;
  const bookmarksFailed =
    status === 'ready' &&
    bookmarks.length > 0 &&
    bookmarkLoadState.key === bookmarkRequestKey &&
    bookmarkLoadState.failed;

  const bookmarkItems = useMemo<BookmarkItem[]>(() => {
    if (bookmarks.length === 0 || bookmarkLoadState.key !== bookmarkRequestKey || bookmarkLoadState.failed) {
      return [];
    }
    const items: BookmarkItem[] = [];
    for (const record of bookmarks) {
      const ayah = bookmarkLoadState.ayahs.get(makeAyahKey(record.surahId, record.ayahNumber));
      const surah = surahById.get(record.surahId);
      if (ayah && surah) {
        items.push({
          ayah,
          surahNameLatin: surah.nameLatin,
          surahNameAr: surah.nameAr,
          note: record.note,
        });
      }
    }
    return items;
  }, [bookmarks, bookmarkLoadState, bookmarkRequestKey, surahById]);

  const searchItems = useMemo<SearchListItem[]>(() => {
    if (!trimmedQuery) return [];
    const items: SearchListItem[] = [];
    if (matchingTopics.length > 0) {
      items.push({
        kind: 'header',
        id: 'hdr-topics',
        label: t('quran.searchTopicSection', { count: matchingTopics.length }),
      });
      for (const topic of matchingTopics) {
        items.push({ kind: 'topic', id: `t-${topic.id}`, topic });
      }
    }
    if (matchingSurahs.length > 0) {
      items.push({
        kind: 'header',
        id: 'hdr-surahs',
        label: t('quran.searchSurahSection', { count: matchingSurahs.length }),
      });
      for (const surah of matchingSurahs) {
        items.push({ kind: 'surah', id: `s-${surah.id}`, surah });
      }
    }
    if (ayahHits.length > 0) {
      const headerLabel =
        searchTotalCount > ayahHits.length
          ? t('quran.searchAyahSectionPaged', {
              lang: activeLang.toUpperCase(),
              loaded: ayahHits.length,
              total: searchTotalCount,
            })
          : t('quran.searchAyahSection', {
              lang: activeLang.toUpperCase(),
              count: ayahHits.length,
            });
      items.push({
        kind: 'header',
        id: 'hdr-ayahs',
        label: headerLabel,
      });
      for (const hit of ayahHits) {
        items.push({ kind: 'ayah', id: `a-${hit.id}`, hit });
      }
    }
    return items;
  }, [trimmedQuery, matchingTopics, matchingSurahs, ayahHits, searchTotalCount, activeLang, t]);

  const openSurah = useCallback(
    (surahId: number) => {
      router.push({
        pathname: '/quran/[surahId]',
        params: { surahId: String(surahId) },
      });
    },
    [router],
  );

  const openAyah = useCallback(
    (surahId: number, ayahNumber: number) => {
      router.push({
        pathname: '/quran/[surahId]',
        params: { surahId: String(surahId), ayah: String(ayahNumber) },
      });
    },
    [router],
  );

  const openTopic = useCallback(
    (topicId: string) => {
      router.push({ pathname: '/quran/topic/[topicId]', params: { topicId } });
    },
    [router],
  );

  const handleRemoveBookmark = useCallback(
    (surahId: number, ayahNumber: number) => {
      void removeBookmark(surahId, ayahNumber).catch(() => {});
    },
    [removeBookmark],
  );

  const lastReadSurah = readingProgress ? surahById.get(readingProgress.surahId) : null;

  const listHeader = (
    <View style={{ gap: 16, paddingBottom: 12 }}>
      <View style={{ gap: 4 }}>
        <AppText font="lexendSemiBold" size={22} lineHeight={28} accessibilityRole="header">
          {t('quran.title')}
        </AppText>
        <AppText color={tokens.textSecondary}>{t('quran.subtitle')}</AppText>
      </View>

      {mutationError ? (
        <Card
          testID="quran-mutation-error"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: tokens.errorSubtle,
            borderColor: tokens.errorText,
            paddingVertical: 12,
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
      ) : null}

      {!trimmedQuery && readingProgress && lastReadSurah ? (
        <Pressable
          testID="last-read-banner"
          accessibilityRole="button"
          accessibilityLabel={`${t('quran.lastRead.label')}: ${t('quran.lastRead.ayahRef', {
            surah: lastReadSurah.nameLatin,
            ayah: readingProgress.ayahNumber,
          })}`}
          onPress={() => openAyah(readingProgress.surahId, readingProgress.ayahNumber)}
          android_ripple={{ color: tokens.border }}
          style={{
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens.primary,
            backgroundColor: tokens.primarySubtle,
          }}
        >
          <BookMarked size={20} color={tokens.primaryTextOnSubtle} strokeWidth={1.75} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText
              font="sansSemiBold"
              size={12}
              lineHeight={16}
              color={tokens.primaryTextOnSubtle}
            >
              {t('quran.lastRead.label')}
            </AppText>
            <AppText font="lexendSemiBold" size={16} lineHeight={22} color={tokens.textPrimary}>
              {t('quran.lastRead.ayahRef', {
                surah: lastReadSurah.nameLatin,
                ayah: readingProgress.ayahNumber,
              })}
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <AppText font="sansSemiBold" size={12} lineHeight={16} color={tokens.primaryTextOnSubtle}>
              {t('quran.lastRead.continueCta')}
            </AppText>
            <ChevronRight size={16} color={tokens.primaryTextOnSubtle} strokeWidth={1.75} />
          </View>
        </Pressable>
      ) : null}

      {!trimmedQuery && quranTrackerEnabled ? (
        <QuranTrackerCard
          summary={trackerSummary}
          onTogglePause={() => {
            const { quranStreakPaused: paused } = useSettingsStore.getState();
            void useQuranStore.getState().setStreakPaused(!paused).catch(() => {});
          }}
          onPressShare={() => {
            useQuranStore.getState().refreshTrackerSummary();
            setShareOpen(true);
          }}
          onPressSettings={() => router.push('/settings')}
        />
      ) : null}

      <View
        style={{
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingLeft: 12,
          paddingRight: trimmedQuery ? 0 : 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: tokens.border,
          backgroundColor: tokens.surfaceElevated,
        }}
      >
        <Search size={18} color={tokens.iconMuted} strokeWidth={1.75} />
        <TextInput
          testID="quran-search-input"
          value={query}
          onChangeText={setQuery}
          placeholder={t('quran.searchPlaceholder')}
          placeholderTextColor={tokens.textSecondary}
          accessibilityLabel={t('quran.searchPlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          style={{
            flex: 1,
            minHeight: 48,
            fontFamily: FONT_FAMILIES.sansRegular,
            fontSize: 15,
            lineHeight: 20,
            color: tokens.textPrimary,
            paddingVertical: 10,
          }}
        />
        {trimmedQuery ? (
          <Pressable
            testID="quran-search-clear"
            accessibilityRole="button"
            accessibilityLabel={t('quran.clearSearch')}
            onPress={() => setQuery('')}
            style={{
              width: 48,
              height: 48,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} color={tokens.textSecondary} strokeWidth={1.75} />
          </Pressable>
        ) : null}
      </View>

      {expandedTerms.length > 0 ? (
        <AppText testID="search-expanded-note" size={12} lineHeight={16} color={tokens.textSecondary}>
          {t('quran.searchExpandedLabel', { terms: expandedTerms.join(', ') })}
        </AppText>
      ) : null}

      {!trimmedQuery && featuredTopics.length > 0 ? (
        <View style={{ gap: 8 }}>
          <AppText font="sansSemiBold" size={13} lineHeight={18} accessibilityRole="header">
            {t('quran.topics.popularTitle')}
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8 }}
          >
            {featuredTopics.map((topic) => (
              <Pressable
                key={topic.id}
                testID={`topic-chip-${topic.id}`}
                accessibilityRole="button"
                onPress={() => openTopic(topic.id)}
                android_ripple={{ color: tokens.border }}
                style={{
                  minHeight: 48,
                  minWidth: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 9999,
                  borderWidth: 1,
                  borderColor: tokens.primary,
                  backgroundColor: tokens.primarySubtle,
                }}
              >
                <AppText
                  font="sansSemiBold"
                  size={13}
                  lineHeight={18}
                  color={tokens.primaryTextOnSubtle}
                >
                  {getTopicTitle(topic, locale)}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>
          <AppText testID="topic-discovery-ai-note" size={12} lineHeight={16} color={tokens.textSecondary}>
            {t('quran.topics.navigationAiNote')}
          </AppText>
        </View>
      ) : null}

      {!trimmedQuery ? (
        <View
          accessibilityRole="tablist"
          style={{
            flexDirection: 'row',
            gap: 8,
            padding: 4,
            borderRadius: 14,
            backgroundColor: tokens.surfaceElevated,
            borderWidth: 1,
            borderColor: tokens.border,
          }}
        >
          {(['surahs', 'bookmarks'] as const).map((mode) => {
            const active = segment === mode;
            const label =
              mode === 'surahs'
                ? t('quran.segments.surahs', { count: surahs.length })
                : t('quran.segments.bookmarks', { count: bookmarks.length });
            return (
              <Pressable
                key={mode}
                testID={`segment-${mode}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setSegment(mode)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: active ? tokens.primary : 'transparent',
                }}
              >
                <AppText
                  font="sansSemiBold"
                  size={13}
                  lineHeight={18}
                  color={active ? tokens.onPrimary : tokens.textPrimary}
                  style={{ textAlign: 'center' }}
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );

  const surahFooter = (
    <View style={{ paddingTop: 16, paddingBottom: 8 }}>
      <AppText
        size={12}
        lineHeight={16}
        color={tokens.textSecondary}
        style={{ textAlign: 'center' }}
      >
        {t('quran.attributionShort')}
      </AppText>
    </View>
  );

  const searchFooter = searchFailed ? (
    <Card
      testID="search-error-state"
      style={{
        marginTop: 12,
        gap: 12,
        alignItems: 'center',
        backgroundColor: tokens.errorSubtle,
        borderColor: tokens.errorText,
      }}
    >
      <AlertTriangle size={22} color={tokens.errorText} strokeWidth={1.75} />
      <AppText
        font="lexendSemiBold"
        size={15}
        lineHeight={22}
        color={tokens.errorText}
        style={{ textAlign: 'center' }}
      >
        {t('quran.errors.searchFailed')}
      </AppText>
      <ActionButton
        testID="search-retry-button"
        variant="primary"
        label={t('common.retry')}
        onPress={() => setSearchRetryNonce((n) => n + 1)}
      />
    </Card>
  ) : searchHasMore ? (
    <View style={{ paddingTop: 16, paddingBottom: 8 }}>
      <ActionButton
        testID="search-load-more"
        label={t('quran.loadMore')}
        disabled={loadingMore}
        onPress={handleLoadMoreSearch}
      />
    </View>
  ) : null;

  if (status === 'idle' || status === 'loading') {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
        <View
          style={{
            flex: 1,
            padding: 16,
            gap: 16,
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ActivityIndicator size="large" color={tokens.primary} />
          <AppText color={tokens.textSecondary}>{t('quran.loading')}</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (status === 'error') {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
        <View
          style={{
            flex: 1,
            padding: 16,
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            justifyContent: 'center',
          }}
        >
          <Card style={{ gap: 12, backgroundColor: tokens.errorSubtle }}>
            <AppText font="lexendSemiBold" size={16} lineHeight={22} color={tokens.errorText}>
              {t('quran.loadError')}
            </AppText>
            <ActionButton
              variant="primary"
              label={t('common.retry')}
              onPress={() => {
                void retry();
              }}
            />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: tokens.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {trimmedQuery ? (
          <FlashList<SearchListItem>
            data={searchItems}
            keyExtractor={(item) => item.id}
            ListHeaderComponent={listHeader}
            ListFooterComponent={searchFooter}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              if (item.kind === 'header') {
                return (
                  <View style={{ paddingTop: 8, gap: 4 }}>
                    <AppText
                      testID={item.id}
                      font="lexendSemiBold"
                      size={13}
                      lineHeight={18}
                      color={tokens.textSecondary}
                    >
                      {item.label}
                    </AppText>
                    {item.id === 'hdr-topics' ? (
                      <AppText testID="search-topics-ai-note" size={12} lineHeight={16} color={tokens.textSecondary}>
                        {t('quran.topics.navigationAiNote')}
                      </AppText>
                    ) : null}
                  </View>
                );
              }
              if (item.kind === 'topic') {
                const { topic } = item;
                return (
                  <Pressable
                    testID={`search-topic-${topic.id}`}
                    accessibilityRole="button"
                    onPress={() => openTopic(topic.id)}
                    android_ripple={{ color: tokens.border }}
                    style={{
                      minHeight: 56,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: tokens.iconMuted,
                      backgroundColor: tokens.surface,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText font="lexendSemiBold" size={15} lineHeight={22}>
                        {getTopicTitle(topic, locale)}
                      </AppText>
                      <AppText size={12} lineHeight={16} color={tokens.textSecondary}>
                        {t(`quran.topics.categories.${topic.category}`)}
                      </AppText>
                    </View>
                    <ChevronRight size={16} color={tokens.iconMuted} strokeWidth={1.75} />
                  </Pressable>
                );
              }
              if (item.kind === 'surah') {
                return (
                  <SurahRow
                    surah={item.surah}
                    displayLang={activeLang}
                    onPress={openSurah}
                  />
                );
              }
              const hit = item.hit;
              return (
                <Pressable
                  testID={`search-hit-${hit.surahId}-${hit.ayahNumber}`}
                  accessibilityRole="button"
                  onPress={() => openAyah(hit.surahId, hit.ayahNumber)}
                  android_ripple={{ color: tokens.border }}
                  style={{
                    padding: 16,
                    gap: 8,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: tokens.border,
                    backgroundColor: tokens.surface,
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
                    <Badge
                      variant="primary"
                      label={`${hit.surahNameLatin} · ${hit.surahId}:${hit.ayahNumber}`}
                    />
                    <Text
                      allowFontScaling={false}
                      style={[
                        ARABIC_TEXT_BASE_STYLE,
                        { fontSize: 18, lineHeight: 36, color: tokens.textPrimary },
                      ]}
                    >
                      {hit.surahNameAr}
                    </Text>
                  </View>
                  <AppText color={tokens.textSecondary}>{hit.matchedTranslation}</AppText>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              searchFailed ? null : isSearching ? (
                <View style={{ paddingVertical: 32, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={tokens.primary} />
                </View>
              ) : (
                <Card
                  testID="search-empty-state"
                  style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}
                >
                  <Search size={24} color={tokens.iconMuted} strokeWidth={1.75} />
                  <AppText
                    font="lexendSemiBold"
                    size={16}
                    lineHeight={22}
                    style={{ textAlign: 'center' }}
                  >
                    {t('quran.empty.searchTitle', { query: trimmedQuery })}
                  </AppText>
                  <ActionButton
                    testID="empty-clear-search"
                    label={t('quran.empty.clearSearchAction')}
                    onPress={() => setQuery('')}
                  />
                </Card>
              )
            }
          />
        ) : segment === 'surahs' ? (
          <FlashList<Surah>
            data={surahs}
            keyExtractor={(item) => String(item.id)}
            ListHeaderComponent={listHeader}
            ListFooterComponent={surahFooter}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }}
            renderItem={({ item }) => (
              <SurahRow
                surah={item}
                displayLang={activeLang}
                onPress={openSurah}
              />
            )}
          />
        ) : (
          <FlashList<BookmarkItem>
            data={bookmarkItems}
            keyExtractor={(item) => makeAyahKey(item.ayah.surahId, item.ayah.ayahNumber)}
            ListHeaderComponent={listHeader}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }}
            renderItem={({ item }) => {
              const { ayah, surahNameLatin, note } = item;
              return (
                <View
                  testID={`bookmark-item-${ayah.surahId}-${ayah.ayahNumber}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: 16,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: tokens.border,
                    backgroundColor: tokens.surface,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openAyah(ayah.surahId, ayah.ayahNumber)}
                    style={{ flex: 1, gap: 6, minHeight: 48 }}
                  >
                    <Badge
                      variant="primary"
                      label={`${surahNameLatin} · ${ayah.surahId}:${ayah.ayahNumber}`}
                    />
                    <Text
                      allowFontScaling={false}
                      style={[
                        ARABIC_TEXT_BASE_STYLE,
                        ARABIC_PRESETS[quranFontSize],
                        { color: tokens.textPrimary, paddingVertical: 8 },
                      ]}
                    >
                      {ayah.textUthmani}
                    </Text>
                    {quranTranslation !== 'none' ? (
                      <AppText color={tokens.textSecondary}>
                        {getAyahTranslationText(ayah, quranTranslation)}
                      </AppText>
                    ) : null}
                    {note ? (
                      <AppText size={13} lineHeight={18} numberOfLines={3}>
                        {note}
                      </AppText>
                    ) : null}
                  </Pressable>
                  <View style={{ gap: 8 }}>
                    <Pressable
                      testID={`bookmark-edit-${ayah.surahId}-${ayah.ayahNumber}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('quran.bookmarks.editNoteA11y', {
                        surah: surahNameLatin,
                        ayah: ayah.ayahNumber,
                      })}
                      onPress={() => setEditing({ ayah, surahNameLatin })}
                      android_ripple={{ color: tokens.border }}
                      style={{
                        width: 48,
                        height: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: tokens.iconMuted,
                      }}
                    >
                      <Pencil size={20} color={tokens.textPrimary} strokeWidth={1.75} />
                    </Pressable>
                    <Pressable
                      testID={`bookmark-remove-${ayah.surahId}-${ayah.ayahNumber}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('quran.reader.bookmarkRemoveA11y', {
                        surah: surahNameLatin,
                        ayah: ayah.ayahNumber,
                      })}
                      onPress={() => handleRemoveBookmark(ayah.surahId, ayah.ayahNumber)}
                      style={{
                        width: 48,
                        height: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: tokens.primary,
                        backgroundColor: tokens.primarySubtle,
                      }}
                    >
                      <Bookmark
                        size={20}
                        color={tokens.primary}
                        fill={tokens.primary}
                        strokeWidth={1.75}
                      />
                    </Pressable>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              bookmarksFailed ? (
                <Card
                  testID="bookmarks-error-state"
                  style={{
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 24,
                    backgroundColor: tokens.errorSubtle,
                    borderColor: tokens.errorText,
                  }}
                >
                  <AlertTriangle size={24} color={tokens.errorText} strokeWidth={1.75} />
                  <AppText
                    font="lexendSemiBold"
                    size={16}
                    lineHeight={22}
                    color={tokens.errorText}
                    style={{ textAlign: 'center' }}
                  >
                    {t('quran.errors.bookmarksLoadFailed')}
                  </AppText>
                  <ActionButton
                    testID="bookmarks-retry-button"
                    variant="primary"
                    label={t('common.retry')}
                    onPress={() => setBookmarksRetryNonce((n) => n + 1)}
                  />
                </Card>
              ) : bookmarksLoading ? (
                <View style={{ paddingVertical: 32, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={tokens.primary} />
                </View>
              ) : (
                <Card
                  testID="bookmarks-empty-state"
                  style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}
                >
                  <Bookmark size={24} color={tokens.iconMuted} strokeWidth={1.75} />
                  <AppText
                    font="lexendSemiBold"
                    size={16}
                    lineHeight={22}
                    style={{ textAlign: 'center' }}
                  >
                    {t('quran.empty.bookmarksTitle')}
                  </AppText>
                  <AppText color={tokens.textSecondary} style={{ textAlign: 'center' }}>
                    {t('quran.empty.bookmarksDesc')}
                  </AppText>
                </Card>
              )
            }
          />
        )}
      </View>
      <AyahActionSheet
        ayah={editing?.ayah ?? null}
        surahNameLatin={editing?.surahNameLatin ?? ''}
        translation={quranTranslation}
        onClose={() => setEditing(null)}
      />
      <ShareStreakSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
      />
    </SafeAreaView>
  );
}
