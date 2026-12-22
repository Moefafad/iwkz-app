import type { QuranDailyPageGoal } from '@/features/settings/types';
import { getUserDatabase, type SqlDatabase } from '@/lib/db';

import type {
  BookmarkRecord,
  QuranDailyGoalRecord,
  QuranReadingLogRecord,
  QuranStreakPauseRecord,
  ReadingProgressRecord,
} from './types';

export const MAX_BOOKMARK_NOTE_LENGTH = 140;

interface BookmarkRow {
  surah_id: number;
  ayah_number: number;
  created_at: number;
  note: string | null;
}

interface ReadingProgressRow {
  surah_id: number;
  ayah_number: number;
  updated_at: number;
}

const mutationQueues = new WeakMap<SqlDatabase, Promise<void>>();

/**
 * Serializes mutations and their result reads per database handle.
 */
async function runSerialized<T>(
  db: SqlDatabase,
  task: () => Promise<T>,
): Promise<T> {
  const previous = mutationQueues.get(db) ?? Promise.resolve();
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(
    () => gate,
    () => gate,
  );
  mutationQueues.set(db, chained);

  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    release();
    if (mutationQueues.get(db) === chained) {
      mutationQueues.delete(db);
    }
  }
}

export function makeAyahKey(surahId: number, ayahNumber: number): string {
  return `${surahId}:${ayahNumber}`;
}

export async function getBookmarks(
  database?: SqlDatabase,
): Promise<BookmarkRecord[]> {
  const db = database ?? (await getUserDatabase());
  const rows = await db.getAllAsync<BookmarkRow>(
    `SELECT surah_id, ayah_number, created_at, note
     FROM bookmarks
     ORDER BY created_at DESC, surah_id ASC, ayah_number ASC`,
  );
  return rows.map((row) => ({
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    createdAt: row.created_at,
    note: row.note,
  }));
}

export function normalizeBookmarkNote(note: string | null | undefined): string | null {
  const normalized = note?.trim() || null;
  if (normalized !== null && normalized.length > MAX_BOOKMARK_NOTE_LENGTH) {
    throw new RangeError(`Bookmark notes cannot exceed ${MAX_BOOKMARK_NOTE_LENGTH} characters`);
  }
  return normalized;
}

export async function upsertBookmark(
  surahId: number,
  ayahNumber: number,
  note?: string | null,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<BookmarkRecord[]> {
  const normalized = normalizeBookmarkNote(note);
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      `INSERT INTO bookmarks (surah_id, ayah_number, created_at, note)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(surah_id, ayah_number) DO UPDATE SET note = excluded.note
       WHERE ?`,
      [surahId, ayahNumber, nowMs, normalized, note === undefined ? 0 : 1],
    );
    return getBookmarks(db);
  });
}

export async function updateBookmarkNote(
  surahId: number,
  ayahNumber: number,
  note: string | null,
  database?: SqlDatabase,
): Promise<BookmarkRecord[]> {
  const normalized = normalizeBookmarkNote(note);
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      'UPDATE bookmarks SET note = ? WHERE surah_id = ? AND ayah_number = ?',
      [normalized, surahId, ayahNumber],
    );
    return getBookmarks(db);
  });
}

export async function removeBookmark(
  surahId: number,
  ayahNumber: number,
  database?: SqlDatabase,
): Promise<BookmarkRecord[]> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      'DELETE FROM bookmarks WHERE surah_id = ? AND ayah_number = ?',
      [surahId, ayahNumber],
    );
    return getBookmarks(db);
  });
}

export async function toggleBookmark(
  surahId: number,
  ayahNumber: number,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<{ bookmarked: boolean; bookmarks: BookmarkRecord[] }> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    const existing = await db.getFirstAsync<{ surah_id: number }>(
      'SELECT surah_id FROM bookmarks WHERE surah_id = ? AND ayah_number = ?',
      [surahId, ayahNumber],
    );

    let bookmarked: boolean;
    if (existing) {
      await db.runAsync(
        'DELETE FROM bookmarks WHERE surah_id = ? AND ayah_number = ?',
        [surahId, ayahNumber],
      );
      bookmarked = false;
    } else {
      await db.runAsync(
        'INSERT INTO bookmarks (surah_id, ayah_number, created_at) VALUES (?, ?, ?)',
        [surahId, ayahNumber, nowMs],
      );
      bookmarked = true;
    }

    const bookmarks = await getBookmarks(db);
    return { bookmarked, bookmarks };
  });
}

export async function getReadingProgress(
  database?: SqlDatabase,
): Promise<ReadingProgressRecord | null> {
  const db = database ?? (await getUserDatabase());
  const row = await db.getFirstAsync<ReadingProgressRow>(
    'SELECT surah_id, ayah_number, updated_at FROM reading_progress WHERE id = 1',
  );
  if (!row) {
    return null;
  }
  return {
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    updatedAt: row.updated_at,
  };
}

export async function setReadingProgress(
  surahId: number,
  ayahNumber: number,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<ReadingProgressRecord> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      `INSERT INTO reading_progress (id, surah_id, ayah_number, updated_at)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         surah_id = excluded.surah_id,
         ayah_number = excluded.ayah_number,
         updated_at = excluded.updated_at`,
      [surahId, ayahNumber, nowMs],
    );
    return {
      surahId,
      ayahNumber,
      updatedAt: nowMs,
    };
  });
}

async function runTransaction(db: SqlDatabase, write: () => Promise<void>): Promise<void> {
  await db.execAsync('BEGIN;');
  try {
    await write();
    await db.execAsync('COMMIT;');
  } catch (error) {
    await db.execAsync('ROLLBACK;');
    throw error;
  }
}

export async function getReadingLogs(database?: SqlDatabase): Promise<QuranReadingLogRecord[]> {
  const db = database ?? (await getUserDatabase());
  return db.getAllAsync<QuranReadingLogRecord>(
    `SELECT date_key AS dateKey, page_number AS pageNumber, logged_at AS loggedAt
     FROM quran_reading_logs ORDER BY date_key, page_number`,
  );
}

export async function logReadingPage(
  dateKey: string,
  pageNumber: number,
  goalSnapshot: QuranDailyPageGoal,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<{ logs: QuranReadingLogRecord[]; goals: QuranDailyGoalRecord[] }> {
  // INSERT OR IGNORE also suppresses CHECK errors, so validate before writing.
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 604) {
    throw new RangeError('Quran page number must be an integer between 1 and 604');
  }
  if (![1, 2, 4, 10, 20].includes(goalSnapshot)) {
    throw new RangeError('Invalid Quran daily page goal');
  }

  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await runTransaction(db, async () => {
      await db.runAsync(
        'INSERT OR IGNORE INTO quran_reading_logs (date_key, page_number, logged_at) VALUES (?, ?, ?)',
        [dateKey, pageNumber, nowMs],
      );
      await db.runAsync(
        'INSERT OR IGNORE INTO quran_daily_goals (date_key, page_goal, updated_at) VALUES (?, ?, ?)',
        [dateKey, goalSnapshot, nowMs],
      );
    });
    const logs = await getReadingLogs(db);
    const goals = await getDailyGoals(db);
    return { logs, goals };
  });
}

export async function removeReadingPage(
  dateKey: string,
  pageNumber: number,
  database?: SqlDatabase,
): Promise<QuranReadingLogRecord[]> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      'DELETE FROM quran_reading_logs WHERE date_key = ? AND page_number = ?',
      [dateKey, pageNumber],
    );
    return getReadingLogs(db);
  });
}

export async function getDailyGoals(database?: SqlDatabase): Promise<QuranDailyGoalRecord[]> {
  const db = database ?? (await getUserDatabase());
  return db.getAllAsync<QuranDailyGoalRecord>(
    `SELECT date_key AS dateKey, page_goal AS pageGoal, updated_at AS updatedAt
     FROM quran_daily_goals ORDER BY date_key`,
  );
}

export async function setDailyGoalSnapshot(
  dateKey: string,
  pageGoal: QuranDailyPageGoal,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<QuranDailyGoalRecord[]> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    await db.runAsync(
      `INSERT INTO quran_daily_goals (date_key, page_goal, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(date_key) DO UPDATE SET
         page_goal = excluded.page_goal,
         updated_at = excluded.updated_at`,
      [dateKey, pageGoal, nowMs],
    );
    return getDailyGoals(db);
  });
}

export async function getStreakPauses(database?: SqlDatabase): Promise<QuranStreakPauseRecord[]> {
  const db = database ?? (await getUserDatabase());
  return db.getAllAsync<QuranStreakPauseRecord>(
    `SELECT id, start_date AS startDate, end_date AS endDate, created_at AS createdAt
     FROM quran_streak_pauses ORDER BY start_date, id`,
  );
}

export async function setStreakPauseState(
  paused: boolean,
  todayDateKey: string,
  previousDateKey: string,
  nowMs = Date.now(),
  database?: SqlDatabase,
): Promise<QuranStreakPauseRecord[]> {
  const db = database ?? (await getUserDatabase());
  return runSerialized(db, async () => {
    if (paused) {
      await db.runAsync(
        `INSERT INTO quran_streak_pauses (start_date, end_date, created_at)
         SELECT ?, NULL, ?
         WHERE NOT EXISTS (SELECT 1 FROM quran_streak_pauses WHERE end_date IS NULL)`,
        [todayDateKey, nowMs],
      );
    } else {
      await runTransaction(db, async () => {
        await db.runAsync(
          'DELETE FROM quran_streak_pauses WHERE end_date IS NULL AND start_date >= ?',
          [todayDateKey],
        );
        await db.runAsync(
          'UPDATE quran_streak_pauses SET end_date = ? WHERE end_date IS NULL',
          [previousDateKey],
        );
      });
    }
    return getStreakPauses(db);
  });
}
