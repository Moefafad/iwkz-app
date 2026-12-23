import { useSettingsStore } from '../../settings/store';
import { getAyahsByKeys } from '../quranRepository';
import type { Ayah, QuranStreakPauseRecord } from '../types';
import { useQuranStore } from '../useQuranStore';
import {
  getReadingProgress,
  logReadingPage,
  removeBookmark,
  removeReadingPage,
  setDailyGoalSnapshot,
  setReadingProgress,
  setStreakPauseState,
  upsertBookmark,
} from '../userQuranRepository';

jest.mock('../quranRepository', () => ({
  getAllSurahs: jest.fn().mockResolvedValue([]),
  getAllTopics: jest.fn().mockResolvedValue([]),
  getAyahsByKeys: jest.fn(),
}));

jest.mock('../userQuranRepository', () => ({
  ...jest.requireActual('../userQuranRepository'),
  getBookmarks: jest.fn().mockResolvedValue([]),
  getDailyGoals: jest.fn().mockResolvedValue([]),
  getReadingLogs: jest.fn().mockResolvedValue([]),
  getReadingProgress: jest.fn().mockResolvedValue(null),
  getStreakPauses: jest.fn().mockResolvedValue([]),
  logReadingPage: jest.fn(),
  removeBookmark: jest.fn(),
  removeReadingPage: jest.fn(),
  setDailyGoalSnapshot: jest.fn(),
  setReadingProgress: jest.fn(),
  setStreakPauseState: jest.fn(),
  upsertBookmark: jest.fn(),
}));

const nowMs = Date.parse('2026-12-31T23:30:00Z');
const todayDateKey = '2027-01-01';
const firstAyah = { surahId: 2, ayahNumber: 1, page: 2 };
const otherPageAyah: Ayah = {
  id: 1,
  surahId: 1,
  ayahNumber: 1,
  page: 1,
  juz: 1,
  textUthmani: '',
  bismillahPrefixLen: 0,
  transId: '',
  transEn: '',
  transDe: '',
};
const earlierProgress = { surahId: 1, ayahNumber: 1, updatedAt: nowMs - 1000 };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(nowMs);
  useSettingsStore.getState().resetSettings();
  useQuranStore.getState().reset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test.each([
  { name: 'missing', previous: null, advances: true },
  { name: 'on a different page', previous: earlierProgress, advances: true },
  { name: 'already on the page', previous: { ...earlierProgress, surahId: 2, ayahNumber: 2 }, advances: false },
])('toggles completion when progress is $name', async ({ previous, advances }) => {
  jest.mocked(getReadingProgress).mockResolvedValueOnce(previous);
  if (previous) {
    const { surahId, ayahNumber } = previous;
    jest.mocked(getAyahsByKeys).mockResolvedValueOnce([
      { ...otherPageAyah, surahId, ayahNumber, page: advances ? 1 : firstAyah.page },
    ]);
  }
  const advanced = { surahId: 2, ayahNumber: 1, updatedAt: nowMs };
  if (advances) jest.mocked(setReadingProgress).mockResolvedValueOnce(advanced);
  jest.mocked(logReadingPage).mockResolvedValueOnce({
    logs: [{ dateKey: todayDateKey, pageNumber: 2, loggedAt: nowMs }],
    goals: [],
  });
  jest.mocked(removeReadingPage).mockResolvedValueOnce([]);
  const store = useQuranStore.getState();
  await store.hydrate();

  await expect(store.togglePageCompleted(2, firstAyah)).resolves.toBe(true);
  if (previous) expect(getAyahsByKeys).toHaveBeenCalledWith([previous]);
  if (advances) {
    expect(setReadingProgress).toHaveBeenCalledWith(firstAyah.surahId, firstAyah.ayahNumber);
  } else {
    expect(setReadingProgress).not.toHaveBeenCalled();
  }
  expect(logReadingPage).toHaveBeenCalledWith(todayDateKey, 2, 2);
  expect(useQuranStore.getState().trackerSummary.todayPages).toEqual([2]);

  await expect(store.togglePageCompleted(2, firstAyah)).resolves.toBe(false);
  expect(removeReadingPage).toHaveBeenCalledWith(todayDateKey, 2);
  expect(setReadingProgress).toHaveBeenCalledTimes(advances ? 1 : 0);
  expect(useQuranStore.getState().readingProgress).toEqual(advances ? advanced : previous);
  expect(useQuranStore.getState().trackerSummary.todayPages).toEqual([]);
});

test('sets and clears a streak pause using the current date', async () => {
  const pause: QuranStreakPauseRecord = {
    id: 1,
    startDate: todayDateKey,
    endDate: null,
    createdAt: nowMs,
  };
  jest.mocked(setStreakPauseState).mockResolvedValueOnce([pause]).mockResolvedValueOnce([]);
  const store = useQuranStore.getState();
  await store.hydrate();

  await store.setStreakPaused(true);
  expect(setStreakPauseState).toHaveBeenNthCalledWith(1, true, todayDateKey);
  expect(useSettingsStore.getState().quranStreakPaused).toBe(true);
  expect(useQuranStore.getState().trackerSummary.todayStatus).toBe('paused');

  await store.setStreakPaused(false);
  expect(setStreakPauseState).toHaveBeenNthCalledWith(2, false, todayDateKey);
  expect(useSettingsStore.getState().quranStreakPaused).toBe(false);
  expect(useQuranStore.getState().trackerSummary.todayStatus).toBe('pending');
});

test('sets the daily goal in settings and snapshots it for today', async () => {
  const dailyGoals = [{ dateKey: todayDateKey, pageGoal: 10 as const, updatedAt: nowMs }];
  jest.mocked(setDailyGoalSnapshot).mockResolvedValueOnce(dailyGoals);
  const store = useQuranStore.getState();
  await store.hydrate();

  await store.setDailyPageGoal(10);

  expect(setDailyGoalSnapshot).toHaveBeenCalledWith(todayDateKey, 10);
  expect(useSettingsStore.getState().quranDailyPageGoal).toBe(10);
  expect(useQuranStore.getState().dailyGoals).toEqual(dailyGoals);
  expect(useQuranStore.getState().trackerSummary.todayGoal).toBe(10);
});

test('saves a bookmark note and removes the bookmark and its key', async () => {
  const bookmark = { surahId: 2, ayahNumber: 1, createdAt: nowMs, note: 'Read again' };
  jest.mocked(upsertBookmark).mockResolvedValueOnce([bookmark]);
  jest.mocked(removeBookmark).mockResolvedValueOnce([]);
  const store = useQuranStore.getState();
  await store.hydrate();

  await store.saveBookmark(2, 1, 'Read again');
  expect(upsertBookmark).toHaveBeenCalledWith(2, 1, 'Read again');
  expect(useQuranStore.getState().bookmarks).toEqual([bookmark]);
  expect(useQuranStore.getState().bookmarkKeys).toEqual({ '2:1': true });

  await store.removeBookmark(2, 1);
  expect(removeBookmark).toHaveBeenCalledWith(2, 1);
  expect(useQuranStore.getState().bookmarks).toEqual([]);
  expect(useQuranStore.getState().bookmarkKeys).toEqual({});
});

test('keeps a completed Dec 17 in the streak on Dec 23 after resuming Dec 22', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-22T12:00:00Z'));
  const open = { id: 1, startDate: '2026-12-18', endDate: null, createdAt: 0 };
  useQuranStore.setState({
    streakPauses: [open],
    readingLogs: [1, 2].map((pageNumber) => ({ dateKey: '2026-12-17', pageNumber, loggedAt: 0 })),
  });
  useSettingsStore.getState().setQuranStreakPaused(true);
  jest.mocked(setStreakPauseState).mockResolvedValueOnce([{ ...open, endDate: '2026-12-22' }]);

  const store = useQuranStore.getState();
  await store.setStreakPaused(false);
  expect(useQuranStore.getState().trackerSummary).toMatchObject({
    todayDateKey: '2026-12-22', activePause: null, isPausedToday: false, todayStatus: 'paused',
  });
  store.refreshTrackerSummary(Date.parse('2026-12-23T12:00:00Z'));
  expect(useQuranStore.getState().trackerSummary.currentStreak).toBe(1);
});
