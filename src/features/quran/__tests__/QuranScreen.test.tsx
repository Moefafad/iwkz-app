import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';

import QuranScreen from '../../../../app/(tabs)/quran';
import { getAllSurahs, getAyahsByKeys, searchAyahsFtsPage } from '../quranRepository';
import type { Ayah, QuranSearchHit, Surah } from '../types';
import { useQuranStore } from '../useQuranStore';
import { getBookmarks, getReadingProgress, toggleBookmark as toggleBookmarkRepo } from '../userQuranRepository';

jest.setTimeout(30_000);

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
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
    getAllTopics: jest.fn().mockResolvedValue([]),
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

beforeEach(async () => {
  jest.clearAllMocks();
  useQuranStore.getState().reset();
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');

  jest.mocked(getAllSurahs).mockResolvedValue(SAMPLE_SURAHS);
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
    jest.mocked(toggleBookmarkRepo).mockResolvedValue({ bookmarked: false, bookmarks: [] });

    const view2 = await render(<QuranScreen />);
    await waitFor(() => expect(view2.getByText('Bookmark (1)')).toBeTruthy());
    await fireEvent.press(view2.getByTestId('segment-bookmarks'));
    await waitFor(() => expect(view2.getByTestId('bookmark-item-2-255')).toBeTruthy());

    await fireEvent.press(view2.getByTestId('bookmark-remove-2-255'));
    await waitFor(() => expect(view2.getByTestId('bookmarks-empty-state')).toBeTruthy());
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
