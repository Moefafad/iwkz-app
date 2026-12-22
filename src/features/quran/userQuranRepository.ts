import { getUserDatabase, type SqlDatabase } from '@/lib/db';

import type { BookmarkRecord, ReadingProgressRecord } from './types';

interface BookmarkRow {
  surah_id: number;
  ayah_number: number;
  created_at: number;
}

interface ReadingProgressRow {
  surah_id: number;
  ayah_number: number;
  updated_at: number;
}

const mutationQueues = new WeakMap<SqlDatabase, Promise<void>>();

/**
 * Serializes read-modify-write mutations per database handle so rapid concurrent
 * bookmark taps never interleave SELECT and INSERT/DELETE or hit PRIMARY KEY errors.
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
    `SELECT surah_id, ayah_number, created_at
     FROM bookmarks
     ORDER BY created_at DESC, surah_id ASC, ayah_number ASC`,
  );
  return rows.map((row) => ({
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    createdAt: row.created_at,
  }));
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
