import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';
import { LIGHT_TOKENS } from '@/shared/theme';

import QuranScreen from '../../../../app/(tabs)/quran';
import { getAllSurahs, getAllTopics, getAyahsByKeys, searchAyahsFtsPage } from '../quranRepository';
import type { Ayah, QuranSearchHit, QuranTopic, Surah } from '../types';
import { useQuranStore } from '../useQuranStore';
import {
  getBookmarks,
  getReadingLogs,
  getReadingProgress,
  removeBookmark as removeBookmarkRepo,
  toggleBookmark as toggleBookmarkRepo,
} from '../userQuranRepository';

jest.setTimeout(30_000);

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

jest.mock('../quranRepository', () => {
  const actual = jest.requireActual('../quranRepository');
  return {
    ...actual,
    getAllSurahs: jest.fn(),
    getAllTopics: jest.fn(),
    getAyahsByKeys: jest.fn(),
    searchAyahsFts: jest.fn(),
    searchAyahsFtsPage: jest.fn(),
  };
});

jest.mock('../userQuranRepository', () => {
  const actual = jest.requireActual('../userQuranRepository');
  return {
    ...actual,
    getBookmarks: jest.fn(),
    getReadingProgress: jest.fn(),
    getReadingLogs: jest.fn().mockResolvedValue([]),
    getDailyGoals: jest.fn().mockResolvedValue([]),
    getStreakPauses: jest.fn().mockResolvedValue([]),
    upsertBookmark: jest.fn().mockResolvedValue([]),
    removeBookmark: jest.fn().mockResolvedValue([]),
    logReadingPage: jest.fn().mockResolvedValue({ logs: [], goals: [] }),
    removeReadingPage: jest.fn().mockResolvedValue([]),
    setDailyGoalSnapshot: jest.fn().mockResolvedValue([]),
    setStreakPauseState: jest.fn().mockResolvedValue([]),
    toggleBookmark: jest.fn(),
    setReadingProgress: jest.fn(),
  };
});

const SAMPLE_SURAHS: Surah[] = [
  {
    id: 1,
    nameAr: 'الفاتحة',
    nameLatin: 'Al-Faatiha',
    nameId: 'Pembukaan',
    nameEn: 'The Opening',
    nameDe: 'Die Eröffnung',
    revelationType: 'Meccan',
    ayahCount: 7,
    hasStandaloneBismillah: false,
    bismillahText: null,
  },
  {
    id: 2,
    nameAr: 'البقرة',
    nameLatin: 'Al-Baqara',
    nameId: 'Sapi Betina',
    nameEn: 'The Cow',
    nameDe: 'Die Kuh',
    revelationType: 'Medinan',
    ayahCount: 286,
    hasStandaloneBismillah: true,
    bismillahText: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
  },
];

const SAMPLE_AYAH: Ayah = {
  id: 262,
  surahId: 2,
  ayahNumber: 255,
  textUthmani: 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ',
  bismillahPrefixLen: 0,
  transId: 'Allah, tidak ada Tuhan selain Dia.',
  transEn: 'Allah - there is no deity except Him.',
  transDe: 'Allah - es gibt keinen Gott außer Ihm.',
  juz: 3,
  page: 42,
};

const SAMPLE_HIT: QuranSearchHit = {
  id: 52,
  surahId: 2,
  ayahNumber: 45,
  surahNameLatin: 'Al-Baqara',
  surahNameAr: 'البقرة',
  textUthmani: 'وَٱسْتَعِينُوا۟ بِٱلصَّبْرِ',
  bismillahPrefixLen: 0,
  matchedTranslation: 'Jadikanlah sabar dan shalat sebagai penolongmu.',
  language: 'id',
  juz: 1,
  page: 7,
};

const SAMPLE_TOPIC: QuranTopic = {
  id: 'larangan-khamr',
  category: 'rulings',
  reviewStatus: 'ai-draft',
  featured: true,
  titleId: 'Larangan Khamr',
  titleEn: 'Prohibition of Intoxicants',
  titleDe: 'Verbot von Berauschendem',
  keywordsId: ['khamr', 'alkohol'],
  keywordsEn: ['alcohol'],
  keywordsDe: ['alkohol'],
  sortOrder: 1,
};

beforeEach(async () => {
  jest.clearAllMocks();
  useQuranStore.getState().reset();
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');
  useSettingsStore.getState().setThemePreference('light');

  jest.mocked(getAllSurahs).mockResolvedValue(SAMPLE_SURAHS);
  jest.mocked(getAllTopics).mockResolvedValue([]);
  jest.mocked(getBookmarks).mockResolvedValue([]);
  jest.mocked(getReadingProgress).mockResolvedValue(null);
  jest.mocked(getAyahsByKeys).mockResolvedValue([]);
  jest.mocked(searchAyahsFtsPage).mockResolvedValue({ hits: [], totalCount: 0, hasMore: false, expandedTerms: [] });
});

describe('QuranScreen', () => {
  it('renders surah rows with exact Arabic typography and Tanzil footer attribution', async () => {
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('surah-row-1')).toBeTruthy());

    expect(view.getByText('Surah (2)')).toBeTruthy();
    expect(view.getByText('Bookmark (0)')).toBeTruthy();
    expect(view.getByText('Al-Faatiha')).toBeTruthy();
    expect(view.getByText('Teks Utsmani: Tanzil Project (CC BY 3.0)')).toBeTruthy();

    const arabicNode = view.getByTestId('surah-ar-1');
    expect(arabicNode.props.allowFontScaling).toBe(false);
    expect(StyleSheet.flatten(arabicNode.props.style)).toMatchObject({
      fontFamily: 'ScheherazadeNew_400Regular',
      fontSize: 22,
      lineHeight: 44,
      includeFontPadding: true,
    });

    await fireEvent.press(view.getByTestId('surah-row-2'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quran/[surahId]',
      params: { surahId: '2' },
    });
  });

  it('shows last-read banner when reading_progress exists and navigates to target ayah', async () => {
    jest.mocked(getReadingProgress).mockResolvedValue({
      surahId: 2,
      ayahNumber: 255,
      updatedAt: 1000,
    });
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('last-read-banner')).toBeTruthy());

    expect(view.getByText('Al-Baqara · Ayat 255')).toBeTruthy();
    await fireEvent.press(view.getByTestId('last-read-banner'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quran/[surahId]',
      params: { surahId: '2', ayah: '255' },
    });
  });

  it('places the tracker after last read and hides it during search', async () => {
    jest.mocked(getReadingProgress).mockResolvedValue({ surahId: 2, ayahNumber: 255, updatedAt: 1000 });
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getAllByTestId(/^(last-read-banner|quran-tracker-card)$/)
      .map((node) => node.props.testID)).toEqual(['last-read-banner', 'quran-tracker-card']));
    await fireEvent.press(view.getByTestId('tracker-settings-button'));
    expect(mockPush).toHaveBeenCalledWith('/settings');
    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'sabar');
    expect(view.queryByTestId('quran-tracker-card')).toBeNull();
  });

  it('hides the tracker when disabled', async () => {
    useSettingsStore.getState().setQuranTrackerEnabled(false);
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('surah-row-1')).toBeTruthy());
    expect(view.queryByTestId('quran-tracker-card')).toBeNull();
  });

  it('opens the share sheet from the tracker card and closes it', async () => {
    const view = await render(<QuranScreen />);
    await fireEvent.press(await view.findByTestId('tracker-share-button'));
    expect(view.getByTestId('share-card-progress')).toBeTruthy();
    await fireEvent.press(view.getByLabelText(i18n.t('common.close')));
    expect(view.queryByTestId('share-card-progress')).toBeNull();
  });

  it('toggles Mode Jeda', async () => {
    const view = await render(<QuranScreen />);
    await fireEvent.press(await view.findByTestId('tracker-pause-toggle'));
    await waitFor(() => expect(useSettingsStore.getState().quranStreakPaused).toBe(true));
    await fireEvent.press(view.getByTestId('tracker-pause-toggle'));
    await waitFor(() => expect(useSettingsStore.getState().quranStreakPaused).toBe(false));
  });

  it('performs paginated FTS5 search, navigates to hits, and shows empty state with clear button', async () => {
    const secondHit: QuranSearchHit = {
      ...SAMPLE_HIT,
      id: 99,
      ayahNumber: 153,
      matchedTranslation: 'Mohonlah pertolongan dengan sabar.',
    };
    jest
      .mocked(searchAyahsFtsPage)
      .mockResolvedValueOnce({ hits: [SAMPLE_HIT], totalCount: 2, hasMore: true, expandedTerms: [] });
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('quran-search-input')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'sabar');
    await waitFor(() => expect(view.getByTestId('search-hit-2-45')).toBeTruthy());
    expect(searchAyahsFtsPage).toHaveBeenCalledWith('sabar', 'id', { limit: 50, offset: 0 });
    expect(view.getByText('Ayat (ID) · 1 dari 2')).toBeTruthy();

    jest
      .mocked(searchAyahsFtsPage)
      .mockResolvedValueOnce({ hits: [secondHit], totalCount: 2, hasMore: false, expandedTerms: [] });
    await fireEvent.press(view.getByTestId('search-load-more'));
    await waitFor(() => expect(view.getByTestId('search-hit-2-153')).toBeTruthy());
    expect(searchAyahsFtsPage).toHaveBeenCalledWith('sabar', 'id', { limit: 50, offset: 1 });

    await fireEvent.press(view.getByTestId('search-hit-2-45'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quran/[surahId]',
      params: { surahId: '2', ayah: '45' },
    });

    jest
      .mocked(searchAyahsFtsPage)
      .mockResolvedValueOnce({ hits: [], totalCount: 0, hasMore: false, expandedTerms: [] });
    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'zzznotfound');
    await waitFor(() => expect(view.getByTestId('search-empty-state')).toBeTruthy());

    await fireEvent.press(view.getByTestId('empty-clear-search'));
    await waitFor(() => expect(view.getByTestId('surah-row-1')).toBeTruthy());
  });

  it('shows search and bookmark errors with retry instead of masquerading as empty results', async () => {
    jest.mocked(searchAyahsFtsPage).mockRejectedValueOnce(new Error('fts boom'));
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('quran-search-input')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'sabar');
    await waitFor(() => expect(view.getByTestId('search-error-state')).toBeTruthy());
    expect(view.queryByTestId('search-empty-state')).toBeNull();

    jest
      .mocked(searchAyahsFtsPage)
      .mockResolvedValueOnce({ hits: [SAMPLE_HIT], totalCount: 1, hasMore: false, expandedTerms: [] });
    await fireEvent.press(view.getByTestId('search-retry-button'));
    await waitFor(() => expect(view.getByTestId('search-hit-2-45')).toBeTruthy());

    await view.unmount();
    useQuranStore.getState().reset();
    jest.mocked(getBookmarks).mockResolvedValue([
      { surahId: 2, ayahNumber: 255, createdAt: 5000, note: null },
    ]);
    jest.mocked(getAyahsByKeys).mockRejectedValueOnce(new Error('db boom'));

    const view2 = await render(<QuranScreen />);
    await waitFor(() => expect(view2.getByText('Bookmark (1)')).toBeTruthy());
    await fireEvent.press(view2.getByTestId('segment-bookmarks'));
    await waitFor(() => expect(view2.getByTestId('bookmarks-error-state')).toBeTruthy());
    expect(view2.queryByTestId('bookmarks-empty-state')).toBeNull();

    jest.mocked(getAyahsByKeys).mockResolvedValueOnce([SAMPLE_AYAH]);
    await fireEvent.press(view2.getByTestId('bookmarks-retry-button'));
    await waitFor(() => expect(view2.getByTestId('bookmark-item-2-255')).toBeTruthy());
  });

  it('switches to Bookmark tab, displays empty state, and removes saved bookmarks', async () => {
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('segment-bookmarks')).toBeTruthy());

    await fireEvent.press(view.getByTestId('segment-bookmarks'));
    expect(view.getByTestId('bookmarks-empty-state')).toBeTruthy();

    await view.unmount();
    useQuranStore.getState().reset();
    jest.mocked(getBookmarks).mockResolvedValue([
      { surahId: 2, ayahNumber: 255, createdAt: 5000, note: null },
    ]);
    jest.mocked(getAyahsByKeys).mockResolvedValue([SAMPLE_AYAH]);
    let finishRemove: () => void = () => {};
    jest.mocked(removeBookmarkRepo).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRemove = () => resolve([]);
        }),
    );

    const view2 = await render(<QuranScreen />);
    await waitFor(() => expect(view2.getByText('Bookmark (1)')).toBeTruthy());
    await fireEvent.press(view2.getByTestId('segment-bookmarks'));
    await waitFor(() => expect(view2.getByTestId('bookmark-item-2-255')).toBeTruthy());

    // A second tap queued before the row disappears must not recreate the bookmark.
    await fireEvent.press(view2.getByTestId('bookmark-remove-2-255'));
    await fireEvent.press(view2.getByTestId('bookmark-remove-2-255'));
    finishRemove();
    await waitFor(() => expect(view2.getByTestId('bookmarks-empty-state')).toBeTruthy());
    await waitFor(() => expect(removeBookmarkRepo).toHaveBeenCalledTimes(2));
    expect(removeBookmarkRepo).toHaveBeenLastCalledWith(2, 255);
    expect(toggleBookmarkRepo).not.toHaveBeenCalled();
  });

  it('refreshes the tracker card and open share card at Berlin midnight', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-22T22:59:58Z') });
    try {
      jest.mocked(getReadingLogs).mockResolvedValueOnce(
        [1, 2].map((pageNumber) => ({ dateKey: '2026-12-22', pageNumber, loggedAt: 1 })),
      );
      const view = await render(<QuranScreen />);
      const getProgress = () => view.getByRole('progressbar').props.accessibilityValue.now;
      await view.findByTestId('tracker-share-button');
      expect(getProgress()).toBe(2);

      await fireEvent.press(view.getByTestId('tracker-share-button'));
      expect(view.getByText('22 Desember 2026')).toBeTruthy();
      expect(view.getByText('2 halaman hari ini')).toBeTruthy();
      await act(() => jest.advanceTimersByTimeAsync(2000));

      expect(getProgress()).toBe(0);
      expect(view.getByText('23 Desember 2026')).toBeTruthy();
      expect(view.getByText('0 halaman hari ini')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows Uthmani text and omits the translation in Arabic-only bookmarks', async () => {
    useSettingsStore.getState().setQuranTranslation('none');
    jest.mocked(getBookmarks).mockResolvedValue([
      { surahId: 2, ayahNumber: 255, createdAt: 5000, note: null },
    ]);
    jest.mocked(getAyahsByKeys).mockResolvedValue([SAMPLE_AYAH]);
    const view = await render(<QuranScreen />);
    await fireEvent.press(await view.findByTestId('segment-bookmarks'));
    await view.findByTestId('bookmark-item-2-255');
    const arabic = view.getByText(SAMPLE_AYAH.textUthmani);
    expect(arabic.props.allowFontScaling).toBe(false);
    expect(StyleSheet.flatten(arabic.props.style)).toMatchObject({
      writingDirection: 'rtl', includeFontPadding: true, paddingVertical: 8,
    });
    expect(view.queryByText(SAMPLE_AYAH.transId)).toBeNull();
  });

  it('shows featured topic chips only while the query is empty and opens the topic', async () => {
    jest.mocked(getAllTopics).mockResolvedValue([
      SAMPLE_TOPIC,
      { ...SAMPLE_TOPIC, id: 'hidden-topic', featured: false },
    ]);
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('topic-chip-larangan-khamr')).toBeTruthy());

    expect(view.getByTestId('topic-discovery-ai-note').props.children).toMatch(/AI.*fatwa.*tafsir/i);
    expect(view.queryByTestId('search-topics-ai-note')).toBeNull();
    expect(view.queryByTestId('topic-chip-hidden-topic')).toBeNull();
    expect(view.getByText('Larangan Khamr')).toBeTruthy();
    expect(
      StyleSheet.flatten(view.getByTestId('topic-chip-larangan-khamr').props.style),
    ).toMatchObject({ minHeight: 48 });

    await fireEvent.press(view.getByTestId('topic-chip-larangan-khamr'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quran/topic/[topicId]',
      params: { topicId: 'larangan-khamr' },
    });

    expect(
      StyleSheet.flatten(view.getByTestId('topic-chip-larangan-khamr').props.style),
    ).toMatchObject({ borderColor: LIGHT_TOKENS.primary });

    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'sabar');
    expect(view.queryByTestId('topic-chip-larangan-khamr')).toBeNull();
  });

  it('orders topic, surah, then ayah matches and discloses expanded search terms', async () => {
    jest.mocked(getAllTopics).mockResolvedValue([SAMPLE_TOPIC]);
    // Fixture surah whose meaning matches the query so all three sections render.
    jest.mocked(getAllSurahs).mockResolvedValue([{ ...SAMPLE_SURAHS[0]!, nameId: 'Alkohol' }]);
    jest.mocked(searchAyahsFtsPage).mockResolvedValue({
      hits: [SAMPLE_HIT],
      totalCount: 1,
      hasMore: false,
      expandedTerms: ['khamr', 'memabukkan'],
    });
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByTestId('quran-search-input')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('quran-search-input'), 'alkohol');
    await waitFor(() => expect(view.getByTestId('hdr-ayahs')).toBeTruthy());

    const headers = view.getAllByTestId(/^hdr-/).map((node) => node.props.testID);
    expect(headers).toEqual(['hdr-topics', 'hdr-surahs', 'hdr-ayahs']);
    expect(view.getByText('Topik Cocok (1)')).toBeTruthy();
    expect(view.getByTestId('search-topics-ai-note').props.children).toMatch(/AI.*fatwa.*tafsir/i);
    expect(view.queryByTestId('topic-discovery-ai-note')).toBeNull();
    expect(view.getByTestId('search-expanded-note').props.children).toContain('khamr, memabukkan');

    expect(
      StyleSheet.flatten(view.getByTestId('search-topic-larangan-khamr').props.style),
    ).toMatchObject({ borderColor: LIGHT_TOKENS.iconMuted });

    await fireEvent.press(view.getByTestId('search-topic-larangan-khamr'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/quran/topic/[topicId]',
      params: { topicId: 'larangan-khamr' },
    });
  });

  it('shows the saved bookmark note and edits it through the ayah action sheet', async () => {
    jest.mocked(getBookmarks).mockResolvedValue([
      { surahId: 2, ayahNumber: 255, createdAt: 5000, note: 'Hafalkan ayat kursi' },
    ]);
    jest.mocked(getAyahsByKeys).mockResolvedValue([SAMPLE_AYAH]);
    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByText('Bookmark (1)')).toBeTruthy());
    await fireEvent.press(view.getByTestId('segment-bookmarks'));
    await waitFor(() => expect(view.getByTestId('bookmark-item-2-255')).toBeTruthy());

    expect(
      within(view.getByTestId('bookmark-item-2-255')).getByText('Hafalkan ayat kursi'),
    ).toBeTruthy();
    expect(view.queryByTestId('action-bookmark-note-input')).toBeNull();

    await fireEvent.press(view.getByTestId('bookmark-edit-2-255'));
    expect(view.getByTestId('action-bookmark-note-input').props.value).toBe('Hafalkan ayat kursi');
  });

  it('renders German locale labels cleanly', async () => {
    useSettingsStore.getState().setLocale('de');
    useSettingsStore.getState().setQuranTranslation('de');
    await i18n.changeLanguage('de');

    const view = await render(<QuranScreen />);
    await waitFor(() => expect(view.getByText('Suren (2)')).toBeTruthy());
    expect(view.getByText('Lesezeichen (0)')).toBeTruthy();
    expect(view.getByText('Die Eröffnung · Mekkanisch · 7 Verse')).toBeTruthy();
  });
});
