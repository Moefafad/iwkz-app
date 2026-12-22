import { create } from 'zustand';

import { getAllSurahs } from './quranRepository';
import type { BookmarkRecord, ReadingProgressRecord, Surah } from './types';
import {
  getBookmarks,
  getReadingProgress,
  makeAyahKey,
  setReadingProgress,
  toggleBookmark as toggleBookmarkRepo,
} from './userQuranRepository';

export type QuranStoreStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface QuranStoreState {
  status: QuranStoreStatus;
  error: string | null;
  mutationError: string | null;
  surahs: Surah[];
  bookmarks: BookmarkRecord[];
  bookmarkKeys: Record<string, true>;
  readingProgress: ReadingProgressRecord | null;
  hydrate: () => Promise<void>;
  retry: () => Promise<void>;
  toggleBookmark: (surahId: number, ayahNumber: number) => Promise<boolean>;
  markLastRead: (surahId: number, ayahNumber: number) => Promise<void>;
  clearMutationError: () => void;
  reset: () => void;
}

function buildBookmarkKeyMap(
  bookmarks: readonly BookmarkRecord[],
): Record<string, true> {
  const map: Record<string, true> = {};
  for (const item of bookmarks) {
    map[makeAyahKey(item.surahId, item.ayahNumber)] = true;
  }
  return map;
}

let inFlightHydrate: Promise<void> | null = null;
let mutationChain: Promise<void> = Promise.resolve();

function enqueueStoreMutation<T>(task: () => Promise<T>): Promise<T> {
  const result = mutationChain.then(task, task);
  mutationChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export const useQuranStore = create<QuranStoreState>()((set, get) => ({
  status: 'idle',
  error: null,
  mutationError: null,
  surahs: [],
  bookmarks: [],
  bookmarkKeys: {},
  readingProgress: null,

  hydrate: async () => {
    if (get().status === 'ready') {
      return;
    }
    if (inFlightHydrate) {
      return inFlightHydrate;
    }
    set({ status: 'loading', error: null });
    inFlightHydrate = (async () => {
      try {
        const [surahs, bookmarks, readingProgress] = await Promise.all([
          getAllSurahs(),
          getBookmarks(),
          getReadingProgress(),
        ]);
        set({
          status: 'ready',
          error: null,
          surahs,
          bookmarks,
          bookmarkKeys: buildBookmarkKeyMap(bookmarks),
          readingProgress,
        });
      } catch (err) {
        set({
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        inFlightHydrate = null;
      }
    })();
    return inFlightHydrate;
  },

  retry: async () => {
    set({ status: 'idle', error: null });
    await get().hydrate();
  },

  toggleBookmark: async (surahId: number, ayahNumber: number) =>
    enqueueStoreMutation(async () => {
      try {
        const { bookmarked, bookmarks } = await toggleBookmarkRepo(surahId, ayahNumber);
        set({
          bookmarks,
          bookmarkKeys: buildBookmarkKeyMap(bookmarks),
          mutationError: null,
        });
        return bookmarked;
      } catch (err) {
        set({ mutationError: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    }),

  markLastRead: async (surahId: number, ayahNumber: number) =>
    enqueueStoreMutation(async () => {
      try {
        const progress = await setReadingProgress(surahId, ayahNumber);
        set({ readingProgress: progress, mutationError: null });
      } catch (err) {
        set({ mutationError: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    }),

  clearMutationError: () => set({ mutationError: null }),

  reset: () => {
    inFlightHydrate = null;
    mutationChain = Promise.resolve();
    set({
      status: 'idle',
      error: null,
      mutationError: null,
      surahs: [],
      bookmarks: [],
      bookmarkKeys: {},
      readingProgress: null,
    });
  },
}));
