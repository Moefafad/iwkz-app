import { create } from 'zustand';

import { useSettingsStore } from '../settings/store';
import type { QuranDailyPageGoal } from '../settings/types';
import { getAllSurahs, getAllTopics, getAyahsByKeys } from './quranRepository';
import {
  computeTrackerSummary,
  resolveTrackerDateKey,
  shiftDateKey,
  type TrackerSummary,
} from './trackerEngine';
import type {
  Ayah,
  BookmarkRecord,
  QuranDailyGoalRecord,
  QuranReadingLogRecord,
  QuranStreakPauseRecord,
  QuranTopic,
  ReadingProgressRecord,
  Surah,
} from './types';
import {
  getBookmarks,
  getDailyGoals,
  getReadingLogs,
  getReadingProgress,
  getStreakPauses,
  logReadingPage,
  makeAyahKey,
  removeBookmark as removeBookmarkRepo,
  removeReadingPage,
  setDailyGoalSnapshot,
  setReadingProgress,
  setStreakPauseState,
  toggleBookmark as toggleBookmarkRepo,
  upsertBookmark,
} from './userQuranRepository';

export type QuranStoreStatus = 'idle' | 'loading' | 'ready' | 'error';

interface TrackerData {
  readingLogs: QuranReadingLogRecord[];
  dailyGoals: QuranDailyGoalRecord[];
  streakPauses: QuranStreakPauseRecord[];
}

export interface QuranStoreState extends TrackerData {
  status: QuranStoreStatus;
  error: string | null;
  mutationError: string | null;
  surahs: Surah[];
  bookmarks: BookmarkRecord[];
  bookmarkKeys: Record<string, true>;
  readingProgress: ReadingProgressRecord | null;
  topics: QuranTopic[];
  trackerSummary: TrackerSummary;
  hydrate: () => Promise<void>;
  retry: () => Promise<void>;
  toggleBookmark: (surahId: number, ayahNumber: number) => Promise<boolean>;
  saveBookmark: (surahId: number, ayahNumber: number, note: string | null) => Promise<void>;
  removeBookmark: (surahId: number, ayahNumber: number) => Promise<void>;
  markLastRead: (surahId: number, ayahNumber: number, pageNumber?: number) => Promise<void>;
  togglePageCompleted: (
    pageNumber: number,
    firstAyah: Pick<Ayah, 'surahId' | 'ayahNumber' | 'page'>,
  ) => Promise<boolean>;
  setDailyPageGoal: (goal: QuranDailyPageGoal) => Promise<void>;
  setStreakPaused: (paused: boolean) => Promise<void>;
  refreshTrackerSummary: (nowMs?: number) => void;
  clearMutationError: () => void;
  reset: () => void;
}

function bookmarkState(bookmarks: BookmarkRecord[]) {
  const bookmarkKeys: Record<string, true> = {};
  for (const { surahId, ayahNumber } of bookmarks) {
    bookmarkKeys[makeAyahKey(surahId, ayahNumber)] = true;
  }
  return { bookmarks, bookmarkKeys };
}

function trackerDateKey(nowMs = Date.now()): string {
  const { locationMode, effectivePrayerSource, lastKnownLocation } = useSettingsStore.getState();
  return resolveTrackerDateKey({
    nowMs,
    locationMode,
    effectivePrayerSource,
    hasLastKnownLocation: lastKnownLocation !== null,
  });
}

function summarizeTracker(data: TrackerData, nowMs?: number) {
  return computeTrackerSummary({
    todayDateKey: trackerDateKey(nowMs),
    logs: data.readingLogs,
    goals: data.dailyGoals,
    pauses: data.streakPauses,
    fallbackGoal: useSettingsStore.getState().quranDailyPageGoal,
  });
}

function initialState() {
  const trackerData: TrackerData = { readingLogs: [], dailyGoals: [], streakPauses: [] };
  return {
    status: 'idle' as const,
    error: null,
    mutationError: null,
    surahs: [],
    ...bookmarkState([]),
    readingProgress: null,
    topics: [],
    ...trackerData,
    trackerSummary: summarizeTracker(trackerData),
  };
}

let inFlightHydrate: Promise<void> | null = null;
let mutationChain: Promise<void> = Promise.resolve();
let storeGeneration = 0;

function enqueueStoreMutation<T>(task: () => Promise<T>): Promise<T> {
  const result = mutationChain.then(task);
  mutationChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const useQuranStore = create<QuranStoreState>()((set, get) => {
  function mutate<T>(
    task: (publish: (state: Partial<QuranStoreState>) => void) => Promise<T>,
  ): Promise<T> {
    const generation = storeGeneration;
    const isCurrent = () => generation === storeGeneration;
    return enqueueStoreMutation(async () => {
      if (!isCurrent()) throw new Error('Quran store was reset');
      const publish = (state: Partial<QuranStoreState>) => {
        if (isCurrent()) {
          set((current) => ({ ...state, trackerSummary: summarizeTracker({ ...current, ...state }) }));
        }
      };
      try {
        const result = await task(publish);
        if (isCurrent()) set({ mutationError: null });
        return result;
      } catch (error) {
        if (isCurrent()) set({ mutationError: errorMessage(error) });
        throw error;
      }
    });
  }

  return {
    ...initialState(),

    hydrate: async () => {
      if (get().status === 'ready') return;
      if (inFlightHydrate) return inFlightHydrate;

      const generation = storeGeneration;
      inFlightHydrate = enqueueStoreMutation(async () => {
        try {
          if (generation !== storeGeneration) return;
          const [surahs, bookmarks, readingProgress, topics, readingLogs, dailyGoals, streakPauses] =
            await Promise.all([
              getAllSurahs(),
              getBookmarks(),
              getReadingProgress(),
              getAllTopics(),
              getReadingLogs(),
              getDailyGoals(),
              getStreakPauses(),
            ]);
          if (generation !== storeGeneration) return;
          const trackerData = { readingLogs, dailyGoals, streakPauses };
          set({
            status: 'ready',
            error: null,
            surahs,
            ...bookmarkState(bookmarks),
            readingProgress,
            topics,
            ...trackerData,
            trackerSummary: summarizeTracker(trackerData),
          });
        } catch (error) {
          if (generation === storeGeneration) set({ status: 'error', error: errorMessage(error) });
        } finally {
          if (generation === storeGeneration) inFlightHydrate = null;
        }
      });
      set({ status: 'loading', error: null });
      return inFlightHydrate;
    },

    retry: async () => {
      set({ status: 'idle', error: null });
      await get().hydrate();
    },

    toggleBookmark: (surahId, ayahNumber) =>
      mutate(async (publish) => {
        const { bookmarked, bookmarks } = await toggleBookmarkRepo(surahId, ayahNumber);
        publish(bookmarkState(bookmarks));
        return bookmarked;
      }),

    saveBookmark: (surahId, ayahNumber, note) =>
      mutate(async (publish) => {
        publish(bookmarkState(await upsertBookmark(surahId, ayahNumber, note)));
      }),

    removeBookmark: (surahId, ayahNumber) =>
      mutate(async (publish) => {
        publish(bookmarkState(await removeBookmarkRepo(surahId, ayahNumber)));
      }),

    markLastRead: (surahId, ayahNumber, pageNumber) =>
      mutate(async (publish) => {
        const todayDateKey = trackerDateKey();
        publish({ readingProgress: await setReadingProgress(surahId, ayahNumber) });
        if (pageNumber !== undefined) {
          const goal = useSettingsStore.getState().quranDailyPageGoal;
          const { logs, goals } = await logReadingPage(todayDateKey, pageNumber, goal);
          publish({ readingLogs: logs, dailyGoals: goals });
        }
      }),

    togglePageCompleted: (pageNumber, firstAyah) =>
      mutate(async (publish) => {
        const todayDateKey = trackerDateKey();
        const state = get();
        const logs = state.status === 'ready' ? state.readingLogs : await getReadingLogs();
        if (logs.some((log) => log.dateKey === todayDateKey && log.pageNumber === pageNumber)) {
          publish({ readingLogs: await removeReadingPage(todayDateKey, pageNumber) });
          return false;
        }

        const progress = state.status === 'ready' ? state.readingProgress : await getReadingProgress();
        const sameAyah = progress?.surahId === firstAyah.surahId
          && progress.ayahNumber === firstAyah.ayahNumber;
        const progressPage = sameAyah
          ? firstAyah.page
          : progress ? (await getAyahsByKeys([progress]))[0]?.page : undefined;

        // Persist progress first so a failed log can be retried as another completion.
        if (progressPage !== pageNumber) {
          publish({ readingProgress: await setReadingProgress(firstAyah.surahId, firstAyah.ayahNumber) });
        }

        const goal = useSettingsStore.getState().quranDailyPageGoal;
        const { logs: updatedLogs, goals } = await logReadingPage(todayDateKey, pageNumber, goal);
        publish({ readingLogs: updatedLogs, dailyGoals: goals });
        return true;
      }),

    setDailyPageGoal: (goal) =>
      mutate(async (publish) => {
        const dailyGoals = await setDailyGoalSnapshot(trackerDateKey(), goal);
        useSettingsStore.getState().setQuranDailyPageGoal(goal);
        publish({ dailyGoals });
      }),

    setStreakPaused: (paused) =>
      mutate(async (publish) => {
        const todayDateKey = trackerDateKey();
        const previousDateKey = shiftDateKey(todayDateKey, -1);
        const streakPauses = await setStreakPauseState(paused, todayDateKey, previousDateKey);
        useSettingsStore.getState().setQuranStreakPaused(paused);
        publish({ streakPauses });
      }),

    refreshTrackerSummary: (nowMs) => set({ trackerSummary: summarizeTracker(get(), nowMs) }),

    clearMutationError: () => set({ mutationError: null }),

    reset: () => {
      storeGeneration += 1;
      inFlightHydrate = null;
      set(initialState());
    },
  };
});
