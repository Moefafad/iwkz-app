import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { useSettingsStore } from '@/features/settings/store';
import i18n from '@/shared/i18n';
import { LIGHT_TOKENS } from '@/shared/theme';

import TopicScreen from '../../../../app/quran/topic/[topicId]';
import { getAllSurahs, getTopicAyahs, getTopicById } from '../quranRepository';
import type { Ayah, QuranTopic, Surah } from '../types';
import { useQuranStore } from '../useQuranStore';

jest.setTimeout(30_000);

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => ({ topicId: 'sabar' }),
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

jest.mock('../quranRepository', () => ({
  ...jest.requireActual('../quranRepository'),
  getAllSurahs: jest.fn(),
  getAllTopics: jest.fn().mockResolvedValue([]),
  getTopicById: jest.fn(),
  getTopicAyahs: jest.fn(),
}));

jest.mock('../userQuranRepository', () => ({
  ...jest.requireActual('../userQuranRepository'),
  getBookmarks: jest.fn().mockResolvedValue([]),
  getReadingProgress: jest.fn().mockResolvedValue(null),
  getReadingLogs: jest.fn().mockResolvedValue([]),
  getDailyGoals: jest.fn().mockResolvedValue([]),
  getStreakPauses: jest.fn().mockResolvedValue([]),
}));

const SURAH: Surah = {
  id: 2,
  nameAr: 'البقرة',
  nameLatin: 'Al-Baqara',
  nameId: 'Sapi Betina',
  nameEn: 'The Cow',
  nameDe: 'Die Kuh',
  revelationType: 'Medinan',
  ayahCount: 286,
  hasStandaloneBismillah: true,
  bismillahText: null,
};

const TOPIC: QuranTopic = {
  id: 'sabar',
  category: 'character',
  reviewStatus: 'ai-draft',
  featured: true,
  titleId: 'Sabar',
  titleEn: 'Patience',
  titleDe: 'Geduld',
  keywordsId: [],
  keywordsEn: [],
  keywordsDe: [],
  sortOrder: 1,
};

const AYAH: Ayah = {
  id: 160,
  surahId: 2,
  ayahNumber: 153,
  textUthmani: 'وَٱسْتَعِينُوا۟ بِٱلصَّبْرِ',
  bismillahPrefixLen: 0,
  transId: 'Mohonlah pertolongan dengan sabar.',
  transEn: 'Seek help through patience.',
  transDe: 'Sucht Hilfe in der Geduld.',
  juz: 2,
  page: 23,
};

beforeEach(async () => {
  jest.clearAllMocks();
  useQuranStore.getState().reset();
  useSettingsStore.getState().resetSettings();
  await i18n.changeLanguage('id');
  useSettingsStore.getState().setThemePreference('light');
  jest.mocked(getAllSurahs).mockResolvedValue([SURAH]);
  jest.mocked(getTopicById).mockResolvedValue(TOPIC);
  jest.mocked(getTopicAyahs).mockResolvedValue([AYAH]);
});

it('shows title, category, AI-draft note, and verbatim ayahs that open the reader', async () => {
  useSettingsStore.getState().setQuranFontSize('L');
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-ayah-2-153')).toBeTruthy());

  expect(getTopicById).toHaveBeenCalledWith('sabar');
  expect(view.getByText('Sabar')).toBeTruthy();
  expect(view.getByText('Akhlak')).toBeTruthy();
  expect(view.getByTestId('topic-ai-note')).toBeTruthy();
  expect(view.getByText('Al-Baqara · 2:153')).toBeTruthy();
  expect(view.getByText(AYAH.transId)).toBeTruthy();

  const arabic = view.getByText(AYAH.textUthmani);
  expect(arabic.props.allowFontScaling).toBe(false);
  expect(StyleSheet.flatten(arabic.props.style)).toMatchObject({
    fontFamily: 'ScheherazadeNew_400Regular',
    fontSize: 32,
    lineHeight: 68,
    paddingVertical: 8,
    includeFontPadding: true,
    writingDirection: 'rtl',
  });

  await fireEvent.press(view.getByTestId('topic-ayah-2-153'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/quran/[surahId]',
    params: { surahId: '2', ayah: '153' },
  });
});

it('renders the stored Tanzil text intact when it carries a Bismillah prefix', async () => {
  const prefix = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ';
  const textUthmani = `${prefix}إِنَّآ أَرْسَلْنَا نُوحًا`;
  jest.mocked(getTopicAyahs).mockResolvedValue([
    { ...AYAH, surahId: 71, ayahNumber: 1, textUthmani, bismillahPrefixLen: prefix.length },
  ]);
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-ayah-71-1')).toBeTruthy());

  expect(view.getByText(textUthmani, { normalizer: (text) => text })).toBeTruthy();
});

it('draws the ayah row boundary with a 3:1 border token', async () => {
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-ayah-2-153')).toBeTruthy());

  expect(StyleSheet.flatten(view.getByTestId('topic-ayah-2-153').props.style)).toMatchObject({
    borderColor: LIGHT_TOKENS.iconMuted,
  });
});

it('omits the AI note for verified topics and the translation for Arabic-only', async () => {
  useSettingsStore.getState().setQuranTranslation('none');
  jest.mocked(getTopicById).mockResolvedValue({ ...TOPIC, reviewStatus: 'verified' });
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-ayah-2-153')).toBeTruthy());

  expect(view.queryByTestId('topic-ai-note')).toBeNull();
  expect(view.queryByText(AYAH.transId)).toBeNull();
});

it('uses the app locale for the topic title and ayah translation when the stored translation is stale', async () => {
  useSettingsStore.getState().setLocale('de');
  useSettingsStore.setState({ quranTranslation: 'en' });

  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-ayah-2-153')).toBeTruthy());

  expect(view.getByText('Geduld')).toBeTruthy();
  expect(view.getByText(AYAH.transDe)).toBeTruthy();
  expect(view.queryByText(AYAH.transEn)).toBeNull();
});

it('reports an unknown topic', async () => {
  jest.mocked(getTopicById).mockResolvedValue(null);
  jest.mocked(getTopicAyahs).mockResolvedValue([]);
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByText('Topik tidak ditemukan.')).toBeTruthy());
});

it('retries after a failed load', async () => {
  jest.mocked(getTopicAyahs).mockRejectedValueOnce(new Error('db boom'));
  const view = await render(<TopicScreen />);
  await waitFor(() => expect(view.getByTestId('topic-retry-button')).toBeTruthy());

  await fireEvent.press(view.getByTestId('topic-retry-button'));
  await waitFor(() => expect(view.getByTestId('topic-ayah-2-153')).toBeTruthy());
});
