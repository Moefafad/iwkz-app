import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { FlatList, StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';
import { DARK_TOKENS, LIGHT_TOKENS } from '@/shared/theme';

import QuranReaderScreen from '../../../../app/quran/[surahId]';
import {
  TANZIL_BISMILLAH_SHADDAH,
  TANZIL_BISMILLAH_STANDARD,
} from '../bismillah';
import {
  getAllJuzStarts,
  getAllSurahs,
  getAyahsByKeys,
  getAyahsByPage,
  getAyahsBySurah,
  getPageStartForSurah,
  getSurahById,
} from '../quranRepository';
import type { Ayah, Surah } from '../types';
import { useQuranStore } from '../useQuranStore';
import {
  getBookmarks,
  getReadingLogs,
  getReadingProgress,
  logReadingPage,
  removeBookmark,
  removeReadingPage,
  setReadingProgress,
  upsertBookmark,
} from '../userQuranRepository';

jest.setTimeout(30_000);

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: { surahId?: string; ayah?: string } = { surahId: '1' };

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace, push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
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
    getAyahsByPage: jest.fn(),
    getAllJuzStarts: jest.fn(),
    getPageStartForSurah: jest.fn(),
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

for (const [id, nameAr, nameLatin] of [
  [112, 'الإخلاص', 'Al-Ikhlaas'],
  [113, 'الفلق', 'Al-Falaq'],
] as const) {
  SURAH_MAP[id] = { ...SURAH_MAP[114]!, id, nameAr, nameLatin };
}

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

function pageAyah(surahId: number, ayahNumber: number, page: number, textUthmani: string): Ayah {
  return {
    ...AYAH_MAP[114]![0]!,
    id: surahId * 1000 + ayahNumber,
    surahId,
    ayahNumber,
    textUthmani,
    page,
  };
}

const PAGE_MAP: Record<number, Ayah[]> = {
  1: AYAH_MAP[1]!,
  2: [AYAH_MAP[2]![0]!],
  42: [pageAyah(2, 253, 42, 'تِلْكَ ٱلرُّسُلُ')],
  48: [AYAH_MAP[2]![1]!],
  49: [pageAyah(2, 283, 49, 'وَإِن كُنتُمْ')],
  582: [pageAyah(78, 1, 582, 'عَمَّ يَتَسَآءَلُونَ')],
  600: AYAH_MAP[114]!,
  604: [
    pageAyah(112, 1, 604, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ'),
    pageAyah(113, 1, 604, 'قُلْ أَعُوذُ بِرَبِّ ٱلْفَلَقِ'),
    AYAH_MAP[114]![0]!,
  ],
};
SURAH_MAP[78] = { ...SURAH_MAP[114]!, id: 78, nameLatin: 'An-Naba' };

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
  jest.mocked(getAyahsByPage).mockImplementation(async (page) => PAGE_MAP[page] ?? []);
  jest.mocked(getAllJuzStarts).mockResolvedValue([
    { juz: 1, surahId: 1, ayahNumber: 1, page: 1 },
    { juz: 30, surahId: 78, ayahNumber: 1, page: 582 },
  ]);
  jest.mocked(getPageStartForSurah).mockImplementation(async (id) => (id === 114 ? 604 : null));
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

  it('toggles translation in the app language and applies the XL font preset from Reading Options', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reading-options-button')).toBeTruthy());

    await fireEvent.press(view.getByTestId('reading-options-button'));
    await waitFor(() => expect(view.getByTestId('reading-opt-size-XL')).toBeTruthy());

    expect(view.getByTestId('reading-opt-trans-show').props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId('reading-opt-trans-none').props.accessibilityState.checked).toBe(false);
    expect(view.queryByTestId('reading-opt-trans-de')).toBeNull();
    expect(view.queryByTestId('reading-opt-trans-id')).toBeNull();
    expect(view.queryByTestId('reading-opt-trans-en')).toBeNull();
    expect(view.getByText(/^Sapi Betina ·/)).toBeTruthy();
    expect(view.getByText('Alif laam miim.')).toBeTruthy();

    await fireEvent.press(view.getByTestId('reading-opt-size-XL'));

    expect(useSettingsStore.getState().quranFontSize).toBe('XL');

    const arabicStyle = StyleSheet.flatten(view.getByTestId('ayah-ar-2-1').props.style);
    expect(arabicStyle).toMatchObject({
      fontSize: 38,
      lineHeight: 80,
      paddingVertical: 8,
      includeFontPadding: true,
    });
    await act(async () => {
      useSettingsStore.getState().setLocale('de');
      await i18n.changeLanguage('de');
    });

    expect(view.getByText(/^Die Kuh ·/)).toBeTruthy();
    expect(view.getByText('Alif-Lam-Mim.')).toBeTruthy();

    await fireEvent.press(view.getByTestId('reading-opt-trans-none'));
    expect(view.getByTestId('reading-opt-trans-none').props.accessibilityState.checked).toBe(true);
    expect(view.queryByTestId('ayah-trans-2-1')).toBeNull();
    expect(view.getByText(/^Die Kuh ·/)).toBeTruthy();

    await fireEvent.press(view.getByTestId('reading-opt-trans-show'));
    expect(view.getByTestId('reading-opt-trans-show').props.accessibilityState?.checked).toBe(true);
    expect(view.getByText('Übersetzung anzeigen')).toBeTruthy();
    expect(view.getByText('Alif-Lam-Mim.')).toBeTruthy();
    expect(view.queryByText('Alif, Lam, Meem.')).toBeNull();
  });

  it('marks an ayah as last read from the action sheet, passing its page', async () => {
    mockParams = { surahId: '2' };
    jest.mocked(setReadingProgress).mockResolvedValue({ surahId: 2, ayahNumber: 1, updatedAt: 200 });
    const original = useQuranStore.getState().markLastRead;
    const markLastRead = jest.fn(original);
    useQuranStore.setState({ markLastRead });

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());
    expect(view.queryByTestId('action-mark-last-read')).toBeNull();

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    await fireEvent.press(view.getByTestId('action-mark-last-read'));

    expect(markLastRead).toHaveBeenCalledWith(2, 1, 2);
    await waitFor(() => expect(view.getByText('Terakhir dibaca')).toBeTruthy());
    expect(view.queryByTestId('action-mark-last-read')).toBeNull();
    useQuranStore.setState({ markLastRead: original });
  });

  it('saves, previews, and removes a bookmark note; the whole card opens the sheet', async () => {
    mockParams = { surahId: '2' };
    jest.mocked(upsertBookmark).mockResolvedValue([
      { surahId: 2, ayahNumber: 1, createdAt: 100, note: 'Doa perlindungan' },
    ]);
    jest.mocked(removeBookmark).mockResolvedValue([]);

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-card-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('ayah-card-2-1'));
    const input = view.getByTestId('action-bookmark-note-input');
    expect(input.props.maxLength).toBe(140);
    expect(view.getByText('0/140')).toBeTruthy();
    expect(view.queryByTestId('action-bookmark-remove')).toBeNull();

    await fireEvent.changeText(input, 'Doa perlindungan');
    expect(view.getByText('16/140')).toBeTruthy();
    await fireEvent.press(view.getByTestId('action-bookmark-save'));

    await waitFor(() => expect(view.getByTestId('ayah-note-2-1')).toBeTruthy());
    expect(upsertBookmark).toHaveBeenCalledWith(2, 1, 'Doa perlindungan');
    expect(view.getByTestId('ayah-note-2-1').props.numberOfLines).toBe(2);
    expect(view.getByTestId('ayah-bookmarked-2-1')).toBeTruthy();

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    expect(view.getByTestId('action-bookmark-note-input').props.value).toBe('Doa perlindungan');
    await fireEvent.press(view.getByTestId('action-bookmark-remove'));
    await waitFor(() => expect(view.queryByTestId('ayah-note-2-1')).toBeNull());
    expect(view.queryByTestId('ayah-bookmarked-2-1')).toBeNull();
  });

  it.each([['light', LIGHT_TOKENS], ['dark', DARK_TOKENS]] as const)(
    'uses the high-contrast outline on enabled reader controls in %s', async (theme, tokens) => {
      useSettingsStore.getState().setThemePreference(theme);
      const view = await render(<QuranReaderScreen />);
      const assertOutline = (id: string) => {
        expect(StyleSheet.flatten(view.getByTestId(id).props.style).borderColor).toBe(tokens.iconMuted);
      };
      await view.findByTestId('ayah-card-1-1');
      assertOutline('ayah-card-1-1');
      assertOutline('reading-options-button');
      await fireEvent.press(view.getByTestId('reading-options-button'));
      assertOutline('reading-opt-mode-mushaf');
      await fireEvent.press(view.getByLabelText(i18n.t('common.close')));
      await fireEvent.press(view.getByTestId('ayah-card-1-1'));
      assertOutline('action-mark-last-read');
      assertOutline('action-bookmark-note-input');
      assertOutline('action-bookmark-save');
    },
  );

  it('gives the note field a boundary with non-text contrast', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    const style = StyleSheet.flatten(view.getByTestId('action-bookmark-note-input').props.style);
    expect(style.borderColor).toBe(LIGHT_TOKENS.iconMuted);
  });

  it.each(['resolves', 'rejects'] as const)(
    'keeps a newer sheet and its draft when an earlier write %s late',
    async (outcome) => {
      mockParams = { surahId: '2' };
      let settle!: () => void;
      jest.mocked(upsertBookmark).mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            settle = () => (outcome === 'resolves' ? resolve([]) : reject(new Error('write failed')));
          }),
      );
      const view = await render(<QuranReaderScreen />);
      await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());

      await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
      await fireEvent.press(view.getByTestId('action-bookmark-save'));
      for (const testID of ['action-bookmark-save', 'action-mark-last-read']) {
        expect(view.getByTestId(testID).props.accessibilityState?.disabled).toBe(true);
        await fireEvent.press(view.getByTestId(testID));
      }

      await fireEvent.press(view.getByLabelText(i18n.t('common.close')));
      await fireEvent.press(view.getByTestId('ayah-actions-2-282'));
      await fireEvent.changeText(view.getByTestId('action-bookmark-note-input'), 'draft baru');
      expect(view.getByTestId('action-bookmark-save').props.accessibilityState?.disabled).toBe(false);

      await act(async () => settle());

      expect(view.getByTestId('action-bookmark-note-input').props.value).toBe('draft baru');
      expect(view.queryByTestId('action-error')).toBeNull();
      expect(upsertBookmark).toHaveBeenCalledTimes(1);
      expect(setReadingProgress).not.toHaveBeenCalled();
    },
  );

  it('opens tafsir only while the internet is reachable', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    await waitFor(() =>
      expect(view.getByTestId('action-open-tafsir').props.accessibilityState?.disabled).toBe(false),
    );
    await fireEvent.press(view.getByTestId('action-open-tafsir'));
    expect(Linking.openURL).toHaveBeenCalledWith('https://quran.com/2:1/tafsirs');

    const listener = jest.mocked(addNetworkStateListener).mock.calls.at(-1)![0];
    await act(async () => listener({ isInternetReachable: false }));

    const button = view.getByTestId('action-open-tafsir');
    expect(button.props.accessibilityState?.disabled).toBe(true);
    expect(StyleSheet.flatten(button.props.style).backgroundColor).toBe(LIGHT_TOKENS.disabledBg);
    expect(view.getByText(i18n.t('quran.actions.offlineRequiresInternet'))).toBeTruthy();
  });

  it('keeps tafsir disabled when the device starts offline', async () => {
    mockParams = { surahId: '2' };
    jest.mocked(getNetworkStateAsync).mockResolvedValueOnce({ isInternetReachable: false });

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());
    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));

    expect(view.getByTestId('action-open-tafsir').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(view.getByTestId('action-open-tafsir'));
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('copies Arabic, the active translation, and the reference', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    await fireEvent.press(view.getByTestId('action-copy-ayah'));

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      'الٓمٓ\n\nAlif laam miim.\n\nAl-Baqara 2:1',
    );
    await waitFor(() => expect(view.getByText(i18n.t('quran.actions.copied'))).toBeTruthy());
  });

  it('omits translation when off and reports a failed copy', async () => {
    mockParams = { surahId: '2' };
    useSettingsStore.getState().setQuranTranslation('none');
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error('denied'));
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-1')).toBeTruthy());

    await fireEvent.press(view.getByTestId('ayah-actions-2-1'));
    await fireEvent.press(view.getByTestId('action-copy-ayah'));

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('الٓمٓ\n\nAl-Baqara 2:1');
    await waitFor(() => expect(view.getByText(i18n.t('quran.actions.copyError'))).toBeTruthy());
  });

  it('switches to Mushaf mode and replaces translation chips with a note', async () => {
    mockParams = { surahId: '2' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reading-options-button')).toBeTruthy());

    await fireEvent.press(view.getByTestId('reading-options-button'));
    expect(view.getByTestId('reading-opt-mode-cards').props.accessibilityState?.checked).toBe(true);
    expect(view.queryByTestId('mushaf-translation-note')).toBeNull();

    await fireEvent.press(view.getByTestId('reading-opt-mode-mushaf'));

    expect(useSettingsStore.getState().quranReaderMode).toBe('mushaf');
    expect(view.getByTestId('mushaf-translation-note')).toBeTruthy();
    expect(view.queryByTestId('reading-opt-trans-show')).toBeNull();
    expect(view.queryByTestId('reading-opt-trans-none')).toBeNull();
  });

  it('renders compact German header (up to 2 lines) and two-button footer without middle attribution', async () => {
    useSettingsStore.getState().setLocale('de');
    useSettingsStore.setState({ quranTranslation: 'en' });
    await i18n.changeLanguage('de');

    mockParams = { surahId: '1' };
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reader-header-sub')).toBeTruthy());

    expect(view.getByTestId('reader-header-title').props.numberOfLines).toBe(2);
    expect(view.getByTestId('reader-header-sub').props.children).toBe('1 · 7 Verse');
    expect(view.getByText(/^Die Eröffnung ·/)).toBeTruthy();
    expect(view.getByText('Im Namen Allahs, des Allerbarmers, des Barmherzigen.')).toBeTruthy();
    expect(view.getByText('DE')).toBeTruthy();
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
    jest.mocked(upsertBookmark).mockRejectedValueOnce(new Error('write failed'));

    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('ayah-actions-2-282')).toBeTruthy());
    await waitFor(() => expect(scrollSpy).toHaveBeenCalledTimes(2));
    expect(scrollSpy).toHaveBeenLastCalledWith({
      index: 1,
      animated: false,
      viewPosition: 0,
    });

    await fireEvent.press(view.getByTestId('ayah-actions-2-282'));
    await fireEvent.changeText(view.getByTestId('action-bookmark-note-input'), 'catatan');
    await fireEvent.press(view.getByTestId('action-bookmark-save'));
    await waitFor(() => expect(view.getByTestId('reader-mutation-error')).toBeTruthy());
    // Sheet stays open with the draft, and shows the failure above the modal backdrop.
    expect(view.getByTestId('action-error')).toBeTruthy();
    expect(view.getByTestId('action-bookmark-note-input').props.value).toBe('catatan');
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('Quran reader Mushaf mode', () => {
  const useMushaf = () => useSettingsStore.getState().setQuranReaderMode('mushaf');

  async function renderReader(params: typeof mockParams) {
    mockParams = params;
    const view = await render(<QuranReaderScreen />);
    await waitFor(() => expect(view.getByTestId('reader-page-badge')).toBeTruthy());
    return view;
  }

  type View = Awaited<ReturnType<typeof renderReader>>;

  async function switchMode(view: View, mode: 'cards' | 'mushaf') {
    await fireEvent.press(view.getByTestId('reading-options-button'));
    await fireEvent.press(view.getByTestId(`reading-opt-mode-${mode}`));
    await fireEvent.press(view.getByLabelText(i18n.t('common.close')));
  }

  async function jumpToPage(view: View, value: string) {
    await fireEvent.press(view.getByTestId('reader-page-badge'));
    await fireEvent.press(view.getByTestId('jump-tab-page'));
    await fireEvent.changeText(view.getByTestId('jump-page-input'), value);
    await fireEvent.press(view.getByTestId('jump-page-go'));
  }

  const expectBadge = (view: View, page: number) =>
    waitFor(() =>
      expect(view.getByTestId('reader-page-badge').props.accessibilityLabel).toBe(`Hal. ${page}`),
    );

  it.each(['cards', 'mushaf'] as const)('opens exact Juz 26 ayah from %s', async (mode) => {
    useSettingsStore.getState().setQuranReaderMode(mode);
    const start = { juz: 26, surahId: 46, ayahNumber: 1, page: 502 };
    jest.mocked(getAllJuzStarts).mockResolvedValue([start]);
    jest.mocked(getAyahsByPage).mockImplementation(async (page) => page === 502
      ? [{ ...pageAyah(45, 33, 502, 'End of Juz 25'), juz: 25 }, { ...pageAyah(46, 1, 502, 'Start of 26'), juz: 26 }]
      : PAGE_MAP[page] ?? []);
    const surahs = Object.values(SURAH_MAP);
    jest.mocked(getAllSurahs).mockResolvedValue([
      ...surahs,
      { ...SURAH_MAP[2]!, id: 45, ayahCount: 37, nameLatin: 'Al-Jathiyah' },
      { ...SURAH_MAP[2]!, id: 46, nameLatin: 'Al-Ahqaf' },
    ]);
    const view = await renderReader({ surahId: '2' });
    await fireEvent.press(view.getByTestId('reader-page-badge'));
    await fireEvent.press(view.getByTestId('jump-tab-juz'));
    await fireEvent.press(await view.findByTestId('jump-juz-26'));

    if (mode === 'mushaf') {
      const ayah = await view.findByTestId('mushaf-ayah-46-1');
      expect(StyleSheet.flatten(ayah.props.style)).toMatchObject({ backgroundColor: LIGHT_TOKENS.primarySubtle });
      expect(ayah.props.accessibilityState.selected).toBe(true);
      await fireEvent.press(view.getByTestId('reader-page-badge'));
      await fireEvent.press(view.getByTestId('jump-tab-juz'));
      expect(view.getByTestId('jump-juz-26').props.accessibilityState.selected).toBe(true);
      await fireEvent.press(view.getByLabelText(i18n.t('common.close')));
      await switchMode(view, 'cards');
    }
    expect(mockReplace).toHaveBeenLastCalledWith({
      pathname: '/quran/[surahId]', params: { surahId: '46', ayah: '1' },
    });
  });

  it('clears the completed-page indicator at Berlin midnight on the same page', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-22T22:59:58Z') });
    try {
      useMushaf();
      jest.mocked(getReadingLogs).mockResolvedValueOnce([{ dateKey: '2026-12-22', pageNumber: 2, loggedAt: 1 }]);
      const view = await renderReader({ surahId: '2' });
      expect(await view.findByText('Hal. 2 selesai hari ini')).toBeTruthy();
      await act(() => jest.advanceTimersByTimeAsync(2000));
      expect(view.getByText('Tandai Hal. 2 Selesai')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('opens the Mushaf on the target ayah page, not page 1, and prefetches neighbors', async () => {
    const view = await renderReader({ surahId: '2', ayah: '282' });
    await switchMode(view, 'mushaf');

    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());
    await expectBadge(view, 48);
    expect(view.queryByTestId('ayah-card-2-282')).toBeNull();
    expect(jest.mocked(getAyahsByPage).mock.calls.map(([page]) => page).sort()).toEqual([47, 48, 49]);
  });

  it('follows the ayah currently visible in the card list', async () => {
    const view = await renderReader({ surahId: '2' });
    await expectBadge(view, 2);

    const list = view.getByTestId('reader-ayah-list');
    await act(async () => {
      list.props.onViewableItemsChanged({
        viewableItems: [{ item: AYAH_MAP[2]![1], index: 1, isViewable: true }],
        changed: [],
      });
    });
    await expectBadge(view, 48);

    await switchMode(view, 'mushaf');
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());
  });

  it('renders one Bismillah banner and strips the prefix from the flowing ayah', async () => {
    useMushaf();
    jest.mocked(getAyahsByPage).mockResolvedValue([
      {
        ...AYAH_MAP[2]![0]!,
        textUthmani: `${TANZIL_BISMILLAH_STANDARD} الٓمٓ`,
        bismillahPrefixLen: TANZIL_BISMILLAH_STANDARD.length + 1,
      },
    ]);
    const view = await renderReader({ surahId: '2' });
    const node = await waitFor(() => view.getByTestId('mushaf-ayah-2-1'));

    expect(view.getAllByText(TANZIL_BISMILLAH_STANDARD)).toHaveLength(1);
    expect(node).toHaveTextContent('الٓمٓ ﴿١﴾', { exact: true });
    expect(StyleSheet.flatten(view.getByTestId('mushaf-text-2').props.style)).toMatchObject({
      fontFamily: 'ScheherazadeNew_400Regular',
      fontSize: 28,
      lineHeight: 60,
      paddingVertical: 8,
      includeFontPadding: true,
      writingDirection: 'rtl',
    });
    expect(view.getByTestId('mushaf-text-2').props.allowFontScaling).toBe(false);
  });

  it('jumps to a typed page and rejects numbers outside 1..604', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2' });

    await jumpToPage(view, '605');
    expect(view.getByTestId('jump-page-error')).toBeTruthy();
    await expectBadge(view, 2);

    await fireEvent.changeText(view.getByTestId('jump-page-input'), '42');
    expect(view.queryByTestId('jump-page-error')).toBeNull();
    const inputStyle = StyleSheet.flatten(view.getByTestId('jump-page-input').props.style);
    expect(inputStyle.borderColor).toBe(LIGHT_TOKENS.iconMuted);
    await fireEvent.press(view.getByTestId('jump-page-go'));

    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-253')).toBeTruthy());
    await expectBadge(view, 42);
    expect(view.queryByTestId('jump-page-input')).toBeNull();
  });

  it('jumps by Juz and by Surah inside the Mushaf', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2' });

    await fireEvent.press(view.getByTestId('reader-page-badge'));
    await fireEvent.press(view.getByTestId('jump-tab-juz'));
    await fireEvent.press(await waitFor(() => view.getByTestId('jump-juz-30')));
    await expectBadge(view, 582);

    await fireEvent.press(view.getByTestId('reader-page-badge'));
    await fireEvent.press(view.getByTestId('jump-surah-114'));
    await expectBadge(view, 604);
    expect(view.getByTestId('reader-header-title')).toHaveTextContent('Al-Ikhlaas');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('turns pages with an RTL swipe and with the footer buttons', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2', ayah: '282' });
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());

    const { gesture } = view.getByTestId('mushaf-gesture-target').props;
    expect(gesture.config).toMatchObject({
      activeOffsetX: [-24, 24],
      failOffsetY: [-18, 18],
      runOnJS: true,
    });
    await act(async () => gesture.handlers.onEnd({ translationX: 80, velocityX: 0 }, true));
    await expectBadge(view, 49);

    await fireEvent.press(view.getByTestId('mushaf-prev-page'));
    await expectBadge(view, 48);
    await fireEvent.press(view.getByTestId('mushaf-next-page'));
    await expectBadge(view, 49);
  });

  it('opens the action sheet with the tapped ayah surah name', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '114' });

    await fireEvent.press(await waitFor(() => view.getByTestId('mushaf-ayah-112-1')));

    expect(view.getByText('Al-Ikhlaas 112:1')).toBeTruthy();
    expect(
      StyleSheet.flatten(view.getByTestId('mushaf-ayah-112-1').props.style).backgroundColor,
    ).toBe(LIGHT_TOKENS.primarySubtle);
  });

  it('marks the page done with its first ayah and reflects the state', async () => {
    useMushaf();
    const original = useQuranStore.getState().togglePageCompleted;
    const togglePageCompleted = jest.fn(original);
    useQuranStore.setState({ togglePageCompleted });

    const view = await renderReader({ surahId: '2', ayah: '282' });
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());
    await waitFor(() => expect(useQuranStore.getState().status).toBe('ready'));
    const { todayDateKey } = useQuranStore.getState().trackerSummary;
    jest.mocked(logReadingPage).mockResolvedValueOnce({
      logs: [{ dateKey: todayDateKey, pageNumber: 48, loggedAt: 1 }],
      goals: [],
    });
    expect(view.getByText('Tandai Hal. 48 Selesai')).toBeTruthy();

    await fireEvent.press(view.getByTestId('mushaf-mark-page-done'));

    expect(togglePageCompleted).toHaveBeenCalledWith(48, AYAH_MAP[2]![1]);
    await waitFor(() => expect(view.getByText('Hal. 48 selesai hari ini')).toBeTruthy());
    await act(async () => useQuranStore.setState({ togglePageCompleted: original }));
  });

  it('replaces the route when the page starts in another surah on return to cards', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2' });
    await jumpToPage(view, '600');
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-114-1')).toBeTruthy());

    await switchMode(view, 'cards');

    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/quran/[surahId]',
      params: { surahId: '114', ayah: '1' },
    });
  });

  it('scrolls to the page first ayah in place when returning within the same surah', async () => {
    const scrollSpy = jest
      .spyOn(FlatList.prototype, 'scrollToIndex')
      .mockImplementation(() => {});
    useMushaf();
    const view = await renderReader({ surahId: '2' });
    await jumpToPage(view, '48');
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());

    await switchMode(view, 'cards');

    await waitFor(() =>
      expect(scrollSpy).toHaveBeenCalledWith({ index: 1, animated: false, viewPosition: 0 }),
    );
    await expectBadge(view, 48);
    expect(mockReplace).not.toHaveBeenCalled();
    scrollSpy.mockRestore();
  });

  it('jumps to a page from the card list', async () => {
    const view = await renderReader({ surahId: '2' });
    await jumpToPage(view, '604');

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/quran/[surahId]',
        params: { surahId: '112', ayah: '1' },
      }),
    );
  });

  it('never shows part of a page, and offers recovery once surah names stay missing', async () => {
    useMushaf();
    const names = deferred<Surah[]>();
    jest.mocked(getAllSurahs).mockReturnValueOnce(names.promise);
    const view = await renderReader({ surahId: '114' });

    await waitFor(() => expect(view.getByText(i18n.t('quran.mushaf.loadingPage'))).toBeTruthy());
    expect(view.queryByTestId('mushaf-ayah-114-1')).toBeNull();
    expect(view.queryByTestId('mushaf-retry')).toBeNull();

    await act(async () => names.resolve([]));
    const retry = await waitFor(() => view.getByTestId('mushaf-retry'));
    expect(view.queryByTestId('mushaf-ayah-114-1')).toBeNull();

    await fireEvent.press(retry);
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-112-1')).toBeTruthy());
  });

  it('keeps the retry of the current page when an earlier page fails late', async () => {
    useMushaf();
    const requests = { 48: deferred<Ayah[]>(), 49: deferred<Ayah[]>() };
    jest.mocked(getAyahsByPage).mockImplementation((page) =>
      page === 48 || page === 49 ? requests[page].promise : Promise.resolve([]),
    );
    const view = await renderReader({ surahId: '2', ayah: '282' });

    await fireEvent.press(view.getByTestId('mushaf-next-page'));
    await act(async () => requests[49].reject(new Error('page 49')));
    await waitFor(() => expect(view.getByTestId('mushaf-retry')).toBeTruthy());

    await act(async () => requests[48].reject(new Error('page 48')));

    expect(view.getByTestId('mushaf-retry')).toBeTruthy();
  });

  it('returns to the last visible card ayah when the page cannot be read', async () => {
    const scrollSpy = jest
      .spyOn(FlatList.prototype, 'scrollToIndex')
      .mockImplementation(() => {});
    jest.mocked(getAyahsByPage).mockRejectedValue(new Error('db closed'));
    const view = await renderReader({ surahId: '2' });
    await act(async () => {
      view.getByTestId('reader-ayah-list').props.onViewableItemsChanged({
        viewableItems: [{ item: AYAH_MAP[2]![1], index: 1, isViewable: true }],
        changed: [],
      });
    });

    await switchMode(view, 'mushaf');
    await waitFor(() => expect(view.getByTestId('mushaf-retry')).toBeTruthy());
    scrollSpy.mockClear();
    await switchMode(view, 'cards');

    await waitFor(() =>
      expect(scrollSpy).toHaveBeenCalledWith({ index: 1, animated: false, viewPosition: 0 }),
    );
    await expectBadge(view, 48);
    expect(mockReplace).not.toHaveBeenCalled();
    scrollSpy.mockRestore();
  });

  it.each([
    [
      'a jump to the same surah',
      async (view: View) => {
        await fireEvent.press(view.getByTestId('reader-page-badge'));
        await fireEvent.press(view.getByTestId('jump-surah-2'));
      },
      0,
    ],
    [
      'a jump to another surah',
      async (view: View) => {
        await fireEvent.press(view.getByTestId('reader-page-badge'));
        await fireEvent.press(view.getByTestId('jump-surah-114'));
      },
      1,
    ],
    [
      'the next surah button',
      async (view: View) => fireEvent.press(view.getByTestId('next-surah-button')),
      1,
    ],
    ['going back', async (view: View) => fireEvent.press(view.getByLabelText('Kembali')), 0],
    ['leaving the reader', async (view: View) => view.unmount(), 0],
  ])('drops a pending page lookup after %s', async (_label, leave, replaceCalls) => {
    const lookup = deferred<Ayah[]>();
    jest.mocked(getAyahsByPage).mockReturnValue(lookup.promise);
    const view = await renderReader({ surahId: '2' });
    await waitFor(() => expect(useQuranStore.getState().status).toBe('ready'));
    await jumpToPage(view, '604');

    await leave(view);
    await act(async () => lookup.resolve(PAGE_MAP[604]!));

    expect(mockReplace).toHaveBeenCalledTimes(replaceCalls);
    expect(mockReplace).not.toHaveBeenCalledWith(
      expect.objectContaining({ params: { surahId: '112', ayah: '1' } }),
    );
  });

  it('rejects a pasted out-of-range page instead of truncating it', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2' });

    await fireEvent.press(view.getByTestId('reader-page-badge'));
    await fireEvent.press(view.getByTestId('jump-tab-page'));
    // Native inputs cut pasted text at maxLength, so there must be none.
    expect(view.getByTestId('jump-page-input').props.maxLength).toBeUndefined();
    await fireEvent.changeText(view.getByTestId('jump-page-input'), '6040');
    await fireEvent.press(view.getByTestId('jump-page-go'));

    expect(view.getByTestId('jump-page-error')).toBeTruthy();
    await expectBadge(view, 2);
  });

  it('gives footer buttons a 3:1 boundary and a distinct disabled fill', async () => {
    useMushaf();
    const view = await renderReader({ surahId: '2', ayah: '282' });
    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-282')).toBeTruthy());
    await waitFor(() => expect(useQuranStore.getState().status).toBe('ready'));
    const styleOf = (testID: string) => StyleSheet.flatten(view.getByTestId(testID).props.style);

    for (const testID of ['mushaf-next-page', 'mushaf-prev-page']) {
      expect(styleOf(testID)).toMatchObject({ borderColor: LIGHT_TOKENS.iconMuted, minHeight: 48 });
    }

    const { todayDateKey } = useQuranStore.getState().trackerSummary;
    jest.mocked(logReadingPage).mockResolvedValueOnce({
      logs: [{ dateKey: todayDateKey, pageNumber: 48, loggedAt: 1 }],
      goals: [],
    });
    await fireEvent.press(view.getByTestId('mushaf-mark-page-done'));
    await waitFor(() => expect(view.getByText('Hal. 48 selesai hari ini')).toBeTruthy());
    expect(styleOf('mushaf-mark-page-done')).toMatchObject({
      borderColor: LIGHT_TOKENS.iconMuted,
      minHeight: 48,
    });

    await jumpToPage(view, '1');
    await expectBadge(view, 1);
    expect(view.getByTestId('mushaf-prev-page').props.accessibilityState?.disabled).toBe(true);
    expect(styleOf('mushaf-prev-page')).toMatchObject({
      backgroundColor: LIGHT_TOKENS.disabledBg,
      borderColor: LIGHT_TOKENS.disabledBg,
    });
  });

  it('offers a retry when a page fails to load', async () => {
    useMushaf();
    jest.mocked(getAyahsByPage).mockRejectedValue(new Error('db closed'));
    const view = await renderReader({ surahId: '2' });
    const retry = await waitFor(() => view.getByTestId('mushaf-retry'));

    jest.mocked(getAyahsByPage).mockImplementation(async (page) => PAGE_MAP[page] ?? []);
    await fireEvent.press(retry);

    await waitFor(() => expect(view.getByTestId('mushaf-ayah-2-1')).toBeTruthy());
  });
});
