import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList, StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';

import QuranReaderScreen from '../../../../app/quran/[surahId]';
import {
  TANZIL_BISMILLAH_SHADDAH,
  TANZIL_BISMILLAH_STANDARD,
} from '../bismillah';
import { getAllSurahs, getAyahsByKeys, getAyahsBySurah, getSurahById } from '../quranRepository';
import type { Ayah, Surah } from '../types';
import { useQuranStore } from '../useQuranStore';
import {
  getBookmarks,
  getReadingProgress,
  logReadingPage,
  removeReadingPage,
  setReadingProgress,
  toggleBookmark as toggleBookmarkRepo,
} from '../userQuranRepository';

jest.setTimeout(30_000);

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: { surahId?: string; ayah?: string } = { surahId: '1' };

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace, push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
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
    getSurahById: jest.fn(),
    getAyahsBySurah: jest.fn(),
    getAyahsByKeys: jest.fn().mockResolvedValue([]),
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

const LONG_282_TEXT = 'يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوٓا۟ إِذَا تَدَايَنتُم بِدَيْنٍ '.repeat(12).trim();

const SURAH_MAP: Record<number, Surah> = {
  1: {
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
  2: {
    id: 2,
    nameAr: 'البقرة',
    nameLatin: 'Al-Baqara',
    nameId: 'Sapi Betina',
    nameEn: 'The Cow',
    nameDe: 'Die Kuh',
    revelationType: 'Medinan',
    ayahCount: 286,
    hasStandaloneBismillah: true,
    bismillahText: TANZIL_BISMILLAH_STANDARD,
  },
  9: {
    id: 9,
    nameAr: 'التوبة',
    nameLatin: 'At-Tawba',
    nameId: 'Pengampunan',
    nameEn: 'The Repentance',
    nameDe: 'Die Reue',
    revelationType: 'Medinan',
    ayahCount: 129,
    hasStandaloneBismillah: false,
    bismillahText: null,
  },
  95: {
    id: 95,
    nameAr: 'التين',
    nameLatin: 'At-Tin',
    nameId: 'Buah Tin',
    nameEn: 'The Fig',
    nameDe: 'Die Feige',
    revelationType: 'Meccan',
    ayahCount: 8,
    hasStandaloneBismillah: true,
    bismillahText: TANZIL_BISMILLAH_SHADDAH,
  },
  114: {
    id: 114,
    nameAr: 'الناس',
    nameLatin: 'An-Naas',
    nameId: 'Manusia',
    nameEn: 'Mankind',
    nameDe: 'Die Menschen',
    revelationType: 'Meccan',
    ayahCount: 6,
    hasStandaloneBismillah: true,
    bismillahText: TANZIL_BISMILLAH_STANDARD,
  },
};

const AYAH_MAP: Record<number, Ayah[]> = {
  1: [
    {
      id: 1,
      surahId: 1,
      ayahNumber: 1,
      textUthmani: TANZIL_BISMILLAH_STANDARD,
      bismillahPrefixLen: 0,
      transId: 'Dengan menyebut nama Allah Yang Maha Pemurah lagi Maha Penyayang.',
      transEn: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
      transDe: 'Im Namen Allahs, des Allerbarmers, des Barmherzigen.',
      juz: 1,
      page: 1,
    },
  ],
  2: [
    {
      id: 8,
      surahId: 2,
      ayahNumber: 1,
      textUthmani: 'الٓمٓ',
      bismillahPrefixLen: 0,
      transId: 'Alif laam miim.',
      transEn: 'Alif, Lam, Meem.',
      transDe: 'Alif-Lam-Mim.',
      juz: 1,
      page: 2,
    },
    {
      id: 289,
      surahId: 2,
      ayahNumber: 282,
      textUthmani: LONG_282_TEXT,
      bismillahPrefixLen: 0,
      transId: 'Hai orang-orang yang beriman, apabila kamu bermuamalah...',
      transEn: 'O you who have believed, when you contract a debt...',
      transDe: 'O die ihr glaubt, wenn ihr ein Schuldverhältnis eingeht...',
      juz: 3,
      page: 48,
    },
  ],
  9: [
    {
      id: 1236,
      surahId: 9,
      ayahNumber: 1,
      textUthmani: 'بَرَآءَةٌ مِّنَ ٱللَّهِ',
      bismillahPrefixLen: 0,
      transId: 'Pernyataan pemutusan hubungan dari Allah.',
      transEn: '[This is a declaration of] disassociation from Allah.',
      transDe: 'Eine Lossagung von Allah.',
      juz: 10,
      page: 187,
    },
  ],
  95: [
    {
      id: 6099,
      surahId: 95,
      ayahNumber: 1,
      textUthmani: 'وَٱلتِّينِ وَٱلزَّيْتُونِ',
      bismillahPrefixLen: 0,
      transId: 'Demi (buah) Tin dan (buah) Zaitun.',
      transEn: 'By the fig and the olive.',
      transDe: 'Bei den Feigen und den Oliven.',
      juz: 30,
      page: 597,
    },
  ],
  114: [
    {
      id: 6231,
      surahId: 114,
      ayahNumber: 1,
      textUthmani: 'قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ',
      bismillahPrefixLen: 0,
      transId: 'Katakanlah: "Aku berlindung kepada Tuhan manusia."',
      transEn: 'Say, "I seek refuge in the Lord of mankind."',
      transDe: 'Sag: Ich nehme Zuflucht beim Herrn der Menschen.',
      juz: 30,
      page: 604,
    },
  ],
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockParams = { surahId: '1' };
  useQuranStore.getState().reset();
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');

  jest.mocked(getAllSurahs).mockResolvedValue(Object.values(SURAH_MAP));
  jest.mocked(getSurahById).mockImplementation(async (id) => SURAH_MAP[id] ?? null);
  jest.mocked(getAyahsBySurah).mockImplementation(async (id) => AYAH_MAP[id] ?? []);
  jest.mocked(getBookmarks).mockResolvedValue([]);
  jest.mocked(getReadingProgress).mockResolvedValue(null);
});

describe('QuranReaderScreen', () => {
  it('renders Al-Fatihah without duplicate Bismillah banner and disables Prev button', async () => {
    mockParams = { surahId: '1' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-ar-1-1')).toBeTruthy());

    expect(view.queryByTestId('bismillah-banner')).toBeNull();
    expect(view.getByTestId('prev-surah-button').props.accessibilityState?.disabled).toBe(true);
    expect(view.getByTestId('next-surah-button').props.accessibilityState?.disabled).toBe(false);

    await fireEvent.press(view.getByTestId('next-surah-button'));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/quran/[surahId]',
      params: { surahId: '2' },
    });
  });

  it('renders At-Tawbah without Bismillah banner and disables Next on Surah 114', async () => {
    mockParams = { surahId: '9' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-ar-9-1')).toBeTruthy());
    expect(view.queryByTestId('bismillah-banner')).toBeNull();

    mockParams = { surahId: '114' };
    const view114 = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view114.getByTestId('ayah-ar-114-1')).toBeTruthy());
    expect(view114.getByTestId('next-surah-button').props.accessibilityState?.disabled).toBe(true);
  });

  it('renders Al-Baqarah with standalone Bismillah, long 2:282 natural wrap, and strict Arabic style', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-ar-2-282')).toBeTruthy());

    expect(view.getByTestId('bismillah-banner')).toBeTruthy();
    expect(view.getByTestId('ayah-ar-2-1').props.children).toBe('الٓمٓ');

    const longNode = view.getByTestId('ayah-ar-2-282');
    expect(longNode.props.allowFontScaling).toBe(false);
    expect(longNode.props.numberOfLines).toBeUndefined();
    expect(longNode.props.children).toBe(LONG_282_TEXT);
    expect(StyleSheet.flatten(longNode.props.style)).toMatchObject({
      fontFamily: 'ScheherazadeNew_400Regular',
      fontSize: 28,
      lineHeight: 60,
      paddingVertical: 8,
      includeFontPadding: true,
      textAlign: 'right',
      writingDirection: 'rtl',
    });
  });

  it('renders Surah 95 with shaddah Bismillah banner and clean Ayah 1', async () => {
    mockParams = { surahId: '95' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-ar-95-1')).toBeTruthy());

    expect(view.getByTestId('bismillah-banner')).toBeTruthy();
    expect(view.getByText(TANZIL_BISMILLAH_SHADDAH)).toBeTruthy();
    expect(view.getByTestId('ayah-ar-95-1').props.children).toBe('وَٱلتِّينِ وَٱلزَّيْتُونِ');
  });

  it('switches translation and XL font preset via Reading Options BottomSheet', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reading-options-button')).toBeTruthy());

    await fireEvent.press(view.getByTestId('reading-options-button'));
    await waitFor(() => expect(view.getByTestId('reading-opt-size-XL')).toBeTruthy());

    await fireEvent.press(view.getByTestId('reading-opt-size-XL'));
    await fireEvent.press(view.getByTestId('reading-opt-trans-de'));

    expect(useSettingsStore.getState().quranFontSize).toBe('XL');
    expect(useSettingsStore.getState().quranTranslation).toBe('de');

    const arabicStyle = StyleSheet.flatten(view.getByTestId('ayah-ar-2-1').props.style);
    expect(arabicStyle).toMatchObject({
      fontSize: 38,
      lineHeight: 80,
      paddingVertical: 8,
      includeFontPadding: true,
    });
    expect(view.getByText('Alif-Lam-Mim.')).toBeTruthy();

    await fireEvent.press(view.getByTestId('reading-opt-trans-none'));
    expect(view.queryByTestId('ayah-trans-2-1')).toBeNull();
  });

  it('toggles bookmark and marks ayah as last read', async () => {
    mockParams = { surahId: '2' };
    jest.mocked(toggleBookmarkRepo).mockResolvedValue({
      bookmarked: true,
      bookmarks: [{ surahId: 2, ayahNumber: 1, createdAt: 100, note: null }],
    });
    jest.mocked(setReadingProgress).mockResolvedValue({
      surahId: 2,
      ayahNumber: 1,
      updatedAt: 200,
    });

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('bookmark-toggle-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('bookmark-toggle-2-1'));
    await waitFor(() =>
      expect(view.getByTestId('bookmark-toggle-2-1').props.accessibilityState?.selected).toBe(true),
    );

    await fireEvent.press(view.getByTestId('mark-last-read-2-1'));
    await waitFor(() =>
      expect(view.getByTestId('mark-last-read-2-1').props.accessibilityState?.selected).toBe(true),
    );
  });

  it('renders compact German header (up to 2 lines) and two-button footer without middle attribution', async () => {
    useSettingsStore.getState().setLocale('de');
    useSettingsStore.getState().setQuranTranslation('de');
    await i18n.changeLanguage('de');

    mockParams = { surahId: '1' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reader-header-sub')).toBeTruthy());

    expect(view.getByTestId('reader-header-title').props.numberOfLines).toBe(2);
    expect(view.getByTestId('reader-header-sub').props.children).toBe('1 · 7 Verse');
    expect(view.getByText('← Vorherige')).toBeTruthy();
    expect(view.getByText('Nächste →')).toBeTruthy();
    expect(view.queryByText(/Tanzil/)).toBeNull();
  });

  it('shows inline error banner when bookmark save fails and retries target ayah scroll', async () => {
    const scrollSpy = jest
      .spyOn(FlatList.prototype, 'scrollToIndex')
      .mockImplementationOnce(() => {
        throw new Error('layout not measured');
      })
      .mockImplementationOnce(() => {});

    mockParams = { surahId: '2', ayah: '282' };
    jest.mocked(toggleBookmarkRepo).mockRejectedValueOnce(new Error('write failed'));

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('bookmark-toggle-2-282')).toBeTruthy());
    await waitFor(() => expect(scrollSpy).toHaveBeenCalledTimes(2));
    expect(scrollSpy).toHaveBeenLastCalledWith({
      index: 1,
      animated: false,
      viewPosition: 0,
    });

    await fireEvent.press(view.getByTestId('bookmark-toggle-2-282'));
    await waitFor(() => expect(view.getByTestId('reader-mutation-error')).toBeTruthy());
    expect(view.getByText('Gagal menyimpan perubahan. Coba lagi.')).toBeTruthy();
    scrollSpy.mockRestore();
  });
});

describe('Quran reader tracker actions', () => {
  it('serializes page toggles and preserves progress already on the page', async () => {
    const firstAyah = { surahId: 1, ayahNumber: 1, page: 1 };
    const progress = { surahId: 1, ayahNumber: 2, updatedAt: 1000 };
    jest.mocked(getReadingProgress).mockResolvedValueOnce(progress);
    jest.mocked(getAyahsByKeys).mockResolvedValueOnce([
      { ...AYAH_MAP[1]![0]!, ayahNumber: 2, page: 1 },
    ]);
    const store = useQuranStore.getState();
    await store.hydrate();
    const { todayDateKey } = useQuranStore.getState().trackerSummary;
    jest.mocked(logReadingPage).mockResolvedValueOnce({
      logs: [{ dateKey: todayDateKey, pageNumber: 1, loggedAt: 1000 }],
      goals: [],
    });

    await expect(Promise.all([
      store.togglePageCompleted(1, firstAyah),
      store.togglePageCompleted(1, firstAyah),
    ])).resolves.toEqual([true, false]);

    expect(getAyahsByKeys).toHaveBeenCalledWith([progress]);
    expect(logReadingPage).toHaveBeenCalledTimes(1);
    expect(removeReadingPage).toHaveBeenCalledWith(todayDateKey, 1);
    expect(setReadingProgress).not.toHaveBeenCalled();
    expect(useQuranStore.getState().readingProgress).toEqual(progress);
    expect(useQuranStore.getState().trackerSummary.todayPages).toEqual([]);
  });

  it('logs only the supplied page when marking an ayah as last read', async () => {
    const progress = { surahId: 114, ayahNumber: 1, updatedAt: 1000 };
    const store = useQuranStore.getState();
    await store.hydrate();
    const { todayDateKey, todayGoal } = useQuranStore.getState().trackerSummary;
    jest.mocked(setReadingProgress).mockResolvedValueOnce(progress);
    jest.mocked(logReadingPage).mockResolvedValueOnce({
      logs: [{ dateKey: todayDateKey, pageNumber: 604, loggedAt: 1000 }],
      goals: [],
    });

    await store.markLastRead(114, 1, 604);

    expect(setReadingProgress).toHaveBeenCalledWith(114, 1);
    expect(logReadingPage).toHaveBeenCalledTimes(1);
    expect(logReadingPage).toHaveBeenCalledWith(todayDateKey, 604, todayGoal);
    expect(useQuranStore.getState().readingProgress).toEqual(progress);
    expect(useQuranStore.getState().trackerSummary.todayPages).toEqual([604]);
  });
});
