/**
 * Real SQLite integration tests powered by Node's built-in `node:sqlite`.
 * Validates the bundled `assets/db/quran_v2.db` asset, FTS5 queries, read-only enforcement,
 * WAL-backed `user.db`, and safe `quran_v1.db -> quran_v2.db` upgrades.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { validateTopicsFile } from '../../../../scripts/build-quran-db';

import {
  EXPECTED_AYAH_COUNT,
  EXPECTED_SURAH_COUNT,
  QuranDatabaseManager,
  USER_DB_SCHEMA_VERSION,
  type KeyValueStore,
  type SqlBindValue,
  type SqlDatabase,
  type SqliteDriver,
} from '@/lib/db';

import {
  TANZIL_BISMILLAH_SHADDAH,
  TANZIL_BISMILLAH_STANDARD,
} from '../bismillah';
import {
  getAllJuzStarts,
  getAllSurahs,
  getAllTopics,
  getAyahsByPage,
  getFeaturedTopics,
  getFirstAyahOfPage,
  getPageStartForJuz,
  getPageStartForSurah,
  getTopicAyahs,
  getTopicById,
  getAyahsByKeys,
  getAyahsBySurah,
  getSurahById,
  normalizeSurahSearchText,
  searchAyahsFts,
  searchAyahsFtsPage,
  searchSurahsLocal,
  searchTopicsLocal,
} from '../quranRepository';
import { computeTrackerSummary } from '../trackerEngine';
import {
  getBookmarks,
  getReadingProgress,
  getDailyGoals,
  getReadingLogs,
  getStreakPauses,
  logReadingPage,
  removeBookmark,
  removeReadingPage,
  setDailyGoalSnapshot,
  setReadingProgress,
  setStreakPauseState,
  toggleBookmark,
  updateBookmarkNote,
  upsertBookmark,
} from '../userQuranRepository';

const QURAN_DB_PATH = path.resolve(process.cwd(), 'assets/db/quran_v2.db');
const MAX_SIZE_BYTES = 14 * 1024 * 1024;

it('validateTopicsFile rejects out-of-range ayah refs and enforces 60..80 range rules', () => {
  const topics = Array.from({ length: 60 }, (_, i) => ({
    id: `topic-${i}`,
    category: 'faith',
    reviewStatus: 'ai-draft',
    featured: false,
    title: { id: 'Iman', en: 'Faith', de: 'Glaube' },
    keywords: { id: ['iman'], en: ['faith'], de: ['glaube'] },
    ayahs: [[1, 1], [1, 2]],
  }));
  const keys = new Set(['1:1', '1:2']);
  expect(validateTopicsFile(topics, keys)).toEqual(topics);
  expect(() => validateTopicsFile(topics.slice(1), keys)).toThrow(/60.*80/);
  expect(() => validateTopicsFile([...topics, ...topics.slice(0, 21)], keys)).toThrow(/60.*80/);
  expect(() => validateTopicsFile(
    [{ ...topics[0], ayahs: [[1, 1], [114, 99]] }, ...topics.slice(1)], keys,
  )).toThrow(/114:99|invalid ayah/i);
  expect(() => validateTopicsFile([topics[1], ...topics.slice(1)], keys)).toThrow(/duplicate.*id/i);
});

function wrapNodeDatabase(raw: DatabaseSync): SqlDatabase {
  return {
    async execAsync(source: string) {
      raw.exec(source);
    },
    async getAllAsync<T>(source: string, params?: SqlBindValue[]) {
      const stmt = raw.prepare(source);
      const rows = params && params.length > 0 ? stmt.all(...params) : stmt.all();
      return rows as T[];
    },
    async getFirstAsync<T>(source: string, params?: SqlBindValue[]) {
      const stmt = raw.prepare(source);
      const row = params && params.length > 0 ? stmt.get(...params) : stmt.get();
      return (row as T | undefined) ?? null;
    },
    async runAsync(source: string, params?: SqlBindValue[]) {
      const stmt = raw.prepare(source);
      const result = params && params.length > 0 ? stmt.run(...params) : stmt.run();
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async closeAsync() {
      raw.close();
    },
  };
}

function createFileSystemDriver(assetPaths: Record<number, string>): SqliteDriver {
  return {
    async importDatabaseFromAssetAsync(databaseName, assetSource, directory) {
      if (!directory) throw new Error('directory required in test driver');
      fs.mkdirSync(directory, { recursive: true });
      const target = path.join(directory, databaseName);
      if (assetSource.forceOverwrite || !fs.existsSync(target)) {
        const src = assetPaths[assetSource.assetId];
        if (!src) throw new Error(`Unknown assetId: ${assetSource.assetId}`);
        fs.copyFileSync(src, target);
      }
    },
    async openDatabaseAsync(databaseName, directory) {
      if (!directory) throw new Error('directory required in test driver');
      fs.mkdirSync(directory, { recursive: true });
      const db = new DatabaseSync(path.join(directory, databaseName));
      return wrapNodeDatabase(db);
    },
    async deleteDatabaseAsync(databaseName, directory) {
      if (!directory) throw new Error('directory required in test driver');
      const target = path.join(directory, databaseName);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    },
  };
}

function createMemoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getString: (key) => data.get(key),
    set: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('quran_v2.db integrity & FTS5 queries', () => {
  let db: SqlDatabase;

  beforeAll(async () => {
    const raw = new DatabaseSync(QURAN_DB_PATH);
    db = wrapNodeDatabase(raw);
    await db.execAsync('PRAGMA query_only = ON;');
  });

  afterAll(async () => {
    await db.closeAsync();
  });

  it('meets size, journal_mode=DELETE, integrity_check, and query_only requirements', async () => {
    const sizeBytes = fs.statSync(QURAN_DB_PATH).size;
    expect(sizeBytes).toBeLessThanOrEqual(MAX_SIZE_BYTES);

    const journal = await db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode');
    expect(journal?.journal_mode.toLowerCase()).toBe('delete');

    const integrity = await db.getFirstAsync<{ integrity_check: string }>('PRAGMA integrity_check');
    expect(integrity?.integrity_check.toLowerCase()).toBe('ok');

    await expect(
      db.runAsync("INSERT INTO meta (key, value) VALUES ('x', 'y')"),
    ).rejects.toThrow(/readonly/i);
  });

  it('contains 114 surahs, 6236 ayahs, and 112 standalone Bismillah banners', async () => {
    const surahs = await getAllSurahs(db);
    expect(surahs).toHaveLength(EXPECTED_SURAH_COUNT);

    const ayahCount = await db.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM ayahs');
    expect(ayahCount?.c).toBe(EXPECTED_AYAH_COUNT);

    const bismillahCount = surahs.filter((s) => s.hasStandaloneBismillah).length;
    expect(bismillahCount).toBe(112);

    // Transliteration normalization and curated Indonesian aliases
    expect(normalizeSurahSearchText('Al-Fatihah')).toBe(normalizeSurahSearchText('Al-Faatiha'));
    expect(searchSurahsLocal(surahs, 'Al-Fatihah').map((s) => s.id)).toContain(1);
    expect(searchSurahsLocal(surahs, 'Al-Kahfi').map((s) => s.id)).toContain(18);
    expect(searchSurahsLocal(surahs, 'At-Taubah').map((s) => s.id)).toContain(9);
    expect(searchSurahsLocal(surahs, 'Al-Kautsar').map((s) => s.id)).toContain(108);
    expect(searchSurahsLocal(surahs, 'Al-Mukminun').map((s) => s.id)).toContain(23);
    expect(searchSurahsLocal(surahs, 'Yasin').map((s) => s.id)).toContain(36);
    expect(searchSurahsLocal(surahs, '36').map((s) => s.id)).toContain(36);
    expect(searchSurahsLocal(surahs, 'الفاتحة').map((s) => s.id)).toContain(1);
  });

  it('verifies Bismillah anti-duplication on Surahs 1, 2, 9, 27:30, 95, 97 and Al-Baqarah 2:282', async () => {
    const s1 = await getSurahById(1, db);
    const a1 = await getAyahsBySurah(1, db);
    expect(s1?.hasStandaloneBismillah).toBe(false);
    expect(a1).toHaveLength(7);
    expect(a1[0]?.textUthmani).toBe(TANZIL_BISMILLAH_STANDARD);

    const s2 = await getSurahById(2, db);
    const a2 = await getAyahsBySurah(2, db);
    expect(s2?.hasStandaloneBismillah).toBe(true);
    expect(s2?.bismillahText).toBe(TANZIL_BISMILLAH_STANDARD);
    expect(a2[0]?.textUthmani).toBe('\u0627\u0644\u0653\u0645\u0653');
    const a282 = a2.find((a) => a.ayahNumber === 282);
    expect(a282).toBeDefined();
    expect(a282!.textUthmani.length).toBeGreaterThan(500);

    const s9 = await getSurahById(9, db);
    const a9 = await getAyahsBySurah(9, db);
    expect(s9?.hasStandaloneBismillah).toBe(false);
    expect(s9?.bismillahText).toBeNull();
    expect(a9[0]?.textUthmani.startsWith('\u0628\u064e\u0631\u064e\u0627\u0653\u0621\u064e\u0629\u064c')).toBe(true);

    const a27 = await getAyahsBySurah(27, db);
    const a27_30 = a27.find((a) => a.ayahNumber === 30);
    expect(a27_30?.textUthmani).toContain(TANZIL_BISMILLAH_STANDARD);
    expect(a27_30?.bismillahPrefixLen).toBe(0);

    const s95 = await getSurahById(95, db);
    const a95 = await getAyahsBySurah(95, db);
    expect(s95?.hasStandaloneBismillah).toBe(true);
    expect(s95?.bismillahText).toBe(TANZIL_BISMILLAH_SHADDAH);
    expect(a95[0]?.textUthmani).toBe(
      '\u0648\u064e\u0671\u0644\u062a\u0651\u0650\u064a\u0646\u0650 \u0648\u064e\u0671\u0644\u0632\u0651\u064e\u064a\u0652\u062a\u064f\u0648\u0646\u0650',
    );

    const s97 = await getSurahById(97, db);
    const a97 = await getAyahsBySurah(97, db);
    expect(s97?.hasStandaloneBismillah).toBe(true);
    expect(s97?.bismillahText).toBe(TANZIL_BISMILLAH_SHADDAH);
    expect(a97[0]?.textUthmani).toBe(
      '\u0625\u0650\u0646\u0651\u064e\u0627\u0653 \u0623\u064e\u0646\u0632\u064e\u0644\u0652\u0646\u064e\u0670\u0647\u064f \u0641\u0650\u0649 \u0644\u064e\u064a\u0652\u0644\u064e\u0629\u0650 \u0671\u0644\u0652\u0642\u064e\u062f\u0652\u0631\u0650',
    );
  });

  it('contains schema-2 topics, keyword arrays, page index and metadata', async () => {
    const topics = await db.getAllAsync<{ keywords_id: string; keywords_en: string; keywords_de: string }>(
      'SELECT keywords_id, keywords_en, keywords_de FROM topics',
    );
    expect(topics.length).toBeGreaterThanOrEqual(60);
    expect(topics.length).toBeLessThanOrEqual(80);
    for (const topic of topics) {
      for (const rawKeywords of [topic.keywords_id, topic.keywords_en, topic.keywords_de]) {
        const keywords: unknown = JSON.parse(rawKeywords);
        expect(Array.isArray(keywords)).toBe(true);
        expect(keywords).not.toHaveLength(0);
        expect(Array.isArray(keywords) && keywords.every((keyword) => typeof keyword === 'string')).toBe(true);
      }
    }

    const links = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM topic_ayahs');
    expect(links?.count).toBeGreaterThan(0);
    await expect(db.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_ayahs_page'",
    )).resolves.toEqual({ name: 'idx_ayahs_page' });

    const metadata = await db.getAllAsync<{ key: string }>(
      "SELECT key FROM meta WHERE key IN ('topics_version', 'topics_count', 'topics_sha256') ORDER BY key",
    );
    expect(metadata.map(({ key }) => key)).toEqual(['topics_count', 'topics_sha256', 'topics_version']);
  });

  it('batches bookmark key lookups cleanly', async () => {
    const rows = await getAyahsByKeys(
      [
        { surahId: 2, ayahNumber: 255 },
        { surahId: 18, ayahNumber: 10 },
      ],
      db,
    );
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => `${r.surahId}:${r.ayahNumber}`).sort()).toEqual(['18:10', '2:255']);
  });

  it('searches sabar, patience, Geduld and handles special FTS5 characters within 200 ms', async () => {
    const t0 = performance.now();
    const sabar = await searchAyahsFts('sabar', 'id', 200, db);
    const sabarMs = performance.now() - t0;
    expect(sabar.length).toBeGreaterThan(0);
    expect(sabarMs).toBeLessThanOrEqual(200);
    expect(sabar.every((h) => h.language === 'id')).toBe(true);

    const tEn = performance.now();
    const patience = await searchAyahsFts('patience', 'en', 200, db);
    const patienceMs = performance.now() - tEn;
    expect(patience).toHaveLength(18);
    expect(patienceMs).toBeLessThanOrEqual(200);
    expect(patience.every((h) => h.language === 'en')).toBe(true);

    const tDe = performance.now();
    const geduld = await searchAyahsFts('Geduld', 'de', 200, db);
    const geduldMs = performance.now() - tDe;
    expect(geduld).toHaveLength(14);
    expect(geduldMs).toBeLessThanOrEqual(200);
    expect(geduld.every((h) => h.language === 'de')).toBe(true);

    // Diacritic folding and NFC/NFD equivalence: "Gute", "Güte", and decomposed "Gu\u0308te"
    const gute = await searchAyahsFts('Gute', 'de', 200, db);
    const guteUmlautNfc = await searchAyahsFts('G\u00fcte', 'de', 200, db);
    const guteUmlautNfd = await searchAyahsFts('Gu\u0308te', 'de', 200, db);
    expect(gute.some((h) => /g[uü]te/i.test(h.matchedTranslation))).toBe(true);
    expect(guteUmlautNfd.map((h) => h.id)).toEqual(guteUmlautNfc.map((h) => h.id));

    // Deterministic pagination for high-frequency queries
    const page1 = await searchAyahsFtsPage('Allah', 'en', { limit: 50, offset: 0 }, db);
    const page2 = await searchAyahsFtsPage('Allah', 'en', { limit: 50, offset: 50 }, db);
    expect(page1.totalCount).toBeGreaterThan(1000);
    expect(page1.hits).toHaveLength(50);
    expect(page1.hasMore).toBe(true);
    expect(page2.hits).toHaveLength(50);
    expect(page2.totalCount).toBe(page1.totalCount);
    const page1Ids = new Set(page1.hits.map((h) => h.id));
    expect(page2.hits.every((h) => !page1Ids.has(h.id))).toBe(true);

    // Column scoping: English-only term must not match Indonesian column
    const crossLang = await searchAyahsFts('patience', 'id', 50, db);
    expect(crossLang).toHaveLength(0);

    // Malformed / special-char queries must never throw
    for (const edge of ['sabar (test', 'OR -', 'NOT AND NEAR', '--- (( )) *** :::', '"quoted"*']) {
      const hits = await searchAyahsFts(edge, 'id', 20, db);
      expect(Array.isArray(hits)).toBe(true);
    }
  });

  it.each([
    ['abraham', 'de', '2:124'], ['moses', 'de', '2:51'], ['jesus', 'de', '2:87'],
    ['joseph', 'de', '12:4'], ['noah', 'de', '3:33'], ['mary', 'de', '3:36'],
    ['maria', 'de', '3:36'], ['solomon', 'de', '2:102'], ['david', 'de', '2:251'],
    ['jonah', 'de', '10:98'], ['riba', 'de', '2:275'], ['zinsen', 'de', '2:278'],
    ['wucher', 'de', '2:276'], ['berauschendes', 'de', '5:90'], ['wein', 'de', '2:219'],
    ['khamr', 'en', '5:90'], ['minuman keras', 'id', '5:91'], ['khamar', 'en', '2:219'],
    ['ibrahim', 'en', '2:124'], ['riba', 'en', '2:278'], ['interest', 'id', '2:275'],
  ] as const)('finds %s in %s at %s', async (query, lang, ref) => {
    const { hits } = await searchAyahsFtsPage(query, lang, { limit: 200 }, db);
    expect(hits.map(({ surahId, ayahNumber }) => surahId + ':' + ayahNumber)).toContain(ref);
    expect(hits.every((hit) => hit.language === lang)).toBe(true);
  });

  it('keeps original search counts when synonym expansion is disabled', async () => {
    const options = { expandSynonyms: false, limit: 200 };
    const en = await searchAyahsFtsPage('patience', 'en', options, db);
    const de = await searchAyahsFtsPage('Geduld', 'de', options, db);
    const id = await searchAyahsFtsPage('patience', 'id', options, db);
    expect([en.totalCount, de.totalCount, id.totalCount]).toEqual([18, 14, 0]);
    expect(en.expandedTerms).toEqual([]);
  });

  it('expands searches within the selected translation and tolerates malformed input', async () => {
    const alcohol = await searchAyahsFtsPage('alkohol', 'id', { limit: 50 }, db);
    expect(alcohol.hits.map(({ surahId, ayahNumber }) => surahId + ':' + ayahNumber))
      .toEqual(expect.arrayContaining(['2:219', '5:90', '5:91']));
    expect(alcohol.hits.every((hit) => hit.language === 'id')).toBe(true);
    expect(alcohol.expandedTerms).toEqual(['khamar', 'memabukkan']);

    const abraham = await searchAyahsFtsPage('ibrahim', 'de', { limit: 50 }, db);
    expect(abraham.hits.length).toBeGreaterThan(0);
    expect(abraham.hits.every((hit) => hit.language === 'de')).toBe(true);

    const patience = await searchAyahsFtsPage('sabar', 'id', { limit: 200 }, db);
    expect(patience.hits.length).toBeGreaterThanOrEqual(80);

    const malformed = await searchAyahsFtsPage('alkohol (test OR - "khamr"*', 'id', {}, db);
    expect(Array.isArray(malformed.hits)).toBe(true);
  });

  it('loads topic metadata and links and searches keywords across languages', async () => {
    const topics = await getAllTopics(db);
    expect(topics.length).toBeGreaterThanOrEqual(60);
    expect(topics.length).toBeLessThanOrEqual(80);
    const matches = searchTopicsLocal(topics, '  Alkoh\u00f6l ');
    expect(matches.length).toBeGreaterThan(0);
    const topic = await getTopicById('khamr-alkohol', db);
    expect(topic?.keywordsId).toEqual(['minuman keras']);
    expect(matches).toContainEqual(topic);
    expect(searchTopicsLocal(topics, 'intoxicating drinks')).toContainEqual(topic);
    expect(searchTopicsLocal(topics, 'berauschende Getranke')).toContainEqual(topic);
    await expect(getTopicById('missing-topic', db)).resolves.toBeNull();
    expect((await getTopicAyahs('khamr-alkohol', db)).length).toBeGreaterThan(0);
    await expect(getFeaturedTopics(db)).resolves.toEqual(topics.filter(({ featured }) => featured));
  });

  it('loads Mushaf page boundaries and all thirty Juz starts in order', async () => {
    const firstPage = await getAyahsByPage(1, db);
    expect(firstPage[0]).toMatchObject({ surahId: 1, ayahNumber: 1 });
    await expect(getFirstAyahOfPage(1, db)).resolves.toEqual(firstPage[0]);
    expect((await getAyahsByPage(604, db)).map(({ surahId }) => surahId)).toEqual(
      expect.arrayContaining([112, 113, 114]),
    );
    await expect(getAyahsByPage(605, db)).resolves.toEqual([]);
    await expect(getFirstAyahOfPage(0, db)).resolves.toBeNull();
    await expect(getPageStartForSurah(114, db)).resolves.toBe(604);
    await expect(getPageStartForSurah(115, db)).resolves.toBeNull();

    const starts = await getAllJuzStarts(db);
    expect(starts.map(({ juz }) => juz)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(starts[0]).toEqual({ juz: 1, surahId: 1, ayahNumber: 1, page: 1 });
    await expect(getPageStartForJuz(30, db)).resolves.toBe(starts[29]?.page);
    await expect(getPageStartForJuz(31, db)).resolves.toBeNull();
  });
});

describe('dual SQLite lifecycle & safe upgrade quran_v1 -> quran_v2', () => {
  let tmpDir: string;
  let v1SourcePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwkz-quran-upgrade-'));
    v1SourcePath = path.join(tmpDir, 'source_v1.db');
    fs.copyFileSync(QURAN_DB_PATH, v1SourcePath);
    const v1Raw = new DatabaseSync(v1SourcePath);
    v1Raw.exec(`
      UPDATE meta SET value = '1' WHERE key = 'schema_version';
      UPDATE meta SET value = 'v1' WHERE key = 'db_version';
      DELETE FROM meta WHERE key LIKE 'topics_%';
      DROP TABLE topic_ayahs;
      DROP TABLE topics;
      DROP INDEX idx_ayahs_page;
    `);
    v1Raw.close();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('preserves WAL user.db bookmarks & reading_progress across upgrade and removes old v1 DB', async () => {
    const driver = createFileSystemDriver({
      1: v1SourcePath,
      2: QURAN_DB_PATH,
    });
    const storage = createMemoryStore();

    const managerV1 = new QuranDatabaseManager({
      driver,
      storage,
      getAssetId: () => 1,
      schemaVersion: 1,
      directory: tmpDir,
    });

    const qDbV1 = await managerV1.getQuranDatabase();
    expect(fs.existsSync(path.join(tmpDir, 'quran_v1.db'))).toBe(true);
    await expect(qDbV1.runAsync("UPDATE meta SET value = 'hack'")).rejects.toThrow(/readonly/i);

    const userDb = await managerV1.getUserDatabase();
    const journal = await userDb.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode');
    expect(journal?.journal_mode.toLowerCase()).toBe('wal');

    await toggleBookmark(2, 255, 1000, userDb);
    await toggleBookmark(18, 10, 2000, userDb);
    await setReadingProgress(2, 282, 3000, userDb);

    // Concurrent bookmark toggles must serialize cleanly without UNIQUE constraint errors.
    const [firstToggle, secondToggle] = await Promise.all([
      toggleBookmark(3, 1, 4000, userDb),
      toggleBookmark(3, 1, 4001, userDb),
    ]);
    expect(firstToggle.bookmarked).toBe(true);
    expect(secondToggle.bookmarked).toBe(false);
    await managerV1.closeAll();

    // Upgrade to schemaVersion 2
    const managerV2 = new QuranDatabaseManager({
      driver,
      storage,
      getAssetId: () => 2,
      schemaVersion: 2,
      directory: tmpDir,
    });

    const qDbV2 = await managerV2.getQuranDatabase();
    const metaVer = await qDbV2.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'schema_version'",
    );
    expect(metaVer?.value).toBe('2');
    expect(fs.existsSync(path.join(tmpDir, 'quran_v2.db'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, 'quran_v1.db'))).toBe(false);

    const userDbAfter = await managerV2.getUserDatabase();
    const bookmarks = await getBookmarks(userDbAfter);
    expect(bookmarks.map((b) => `${b.surahId}:${b.ayahNumber}`)).toEqual(['18:10', '2:255']);
    const progress = await getReadingProgress(userDbAfter);
    expect(progress).toEqual({ surahId: 2, ayahNumber: 282, updatedAt: 3000 });

    await managerV2.closeAll();
  });

  it('keeps quran_v1.db intact on failed upgrade and recovers on retry with the same manager', async () => {
    const v2Path = path.join(tmpDir, 'candidate_v2.db');
    fs.copyFileSync(v1SourcePath, v2Path);

    const driver = createFileSystemDriver({
      1: v1SourcePath,
      2: v2Path,
    });
    const storage = createMemoryStore();

    const managerV1 = new QuranDatabaseManager({
      driver,
      storage,
      getAssetId: () => 1,
      schemaVersion: 1,
      directory: tmpDir,
    });
    await managerV1.getQuranDatabase();
    await managerV1.closeAll();

    const managerV2 = new QuranDatabaseManager({
      driver,
      storage,
      getAssetId: () => 2,
      schemaVersion: 2,
      directory: tmpDir,
    });

    await expect(managerV2.getQuranDatabase()).rejects.toThrow(/schema_version/i);
    expect(fs.existsSync(path.join(tmpDir, 'quran_v1.db'))).toBe(true);

    // Replace invalid candidate asset with a valid schema_version=2 DB and retry the same manager.
    fs.copyFileSync(QURAN_DB_PATH, v2Path);

    const recovered = await managerV2.getQuranDatabase();
    const row = await recovered.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'schema_version'",
    );
    expect(row?.value).toBe('2');
    expect(fs.existsSync(path.join(tmpDir, 'quran_v1.db'))).toBe(false);
    await managerV2.closeAll();
  });
});

describe('user.db migration and tracker repository', () => {
  let tmpDir: string;
  let manager: QuranDatabaseManager;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwkz-quran-user-'));
    manager = new QuranDatabaseManager({
      driver: createFileSystemDriver({}),
      storage: createMemoryStore(),
      getAssetId: () => 1,
      directory: tmpDir,
    });
  });

  afterEach(async () => {
    await manager.closeAll();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('migrates v1 user.db (user_version=0) to v2 idempotently without losing bookmarks or reading_progress', async () => {
    const legacy = new DatabaseSync(path.join(tmpDir, 'user.db'));
    try {
      legacy.exec(`
        CREATE TABLE bookmarks (
          surah_id INTEGER NOT NULL,
          ayah_number INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (surah_id, ayah_number)
        );
        CREATE TABLE reading_progress (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          surah_id INTEGER NOT NULL,
          ayah_number INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        INSERT INTO bookmarks VALUES (2, 255, 1000), (18, 10, 2000);
        INSERT INTO reading_progress VALUES (1, 2, 282, 3000);
      `);
      expect(legacy.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });
    } finally {
      legacy.close();
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const db = await manager.getUserDatabase();
      await expect(db.getFirstAsync('PRAGMA user_version')).resolves.toEqual({ user_version: 2 });
      expect(USER_DB_SCHEMA_VERSION).toBe(2);
      await expect(db.getFirstAsync('PRAGMA journal_mode')).resolves.toEqual({ journal_mode: 'wal' });
      await expect(getBookmarks(db)).resolves.toEqual([
        { surahId: 18, ayahNumber: 10, createdAt: 2000, note: null },
        { surahId: 2, ayahNumber: 255, createdAt: 1000, note: null },
      ]);
      await expect(getReadingProgress(db)).resolves.toEqual({
        surahId: 2, ayahNumber: 282, updatedAt: 3000,
      });
      await manager.closeAll();
    }
  });

  it('enforces 140-char bookmark note limit, page 1..604 check, goal check, and open-pause lifecycle', async () => {
    const db = await manager.getUserDatabase();
    const note = 'x'.repeat(140);
    await expect(upsertBookmark(2, 255, `  ${note}  `, 1000, db)).resolves.toEqual([
      { surahId: 2, ayahNumber: 255, createdAt: 1000, note },
    ]);
    await expect(upsertBookmark(2, 255, `${note}x`, 2000, db)).rejects.toThrow(RangeError);
    await expect(upsertBookmark(2, 255, undefined, 2000, db)).resolves.toEqual([
      { surahId: 2, ayahNumber: 255, createdAt: 1000, note },
    ]);
    await expect(updateBookmarkNote(2, 255, '  ', db)).resolves.toEqual([
      { surahId: 2, ayahNumber: 255, createdAt: 1000, note: null },
    ]);
    await expect(removeBookmark(2, 255, db)).resolves.toEqual([]);

    const today = '2026-12-22';
    for (const invalidPage of [0, 605]) {
      await expect(logReadingPage(today, invalidPage, 2, 1000, db)).rejects.toThrow(RangeError);
      await expect(db.runAsync('INSERT INTO quran_reading_logs VALUES (?, ?, 1000)', [today, invalidPage]))
        .rejects.toThrow(/CHECK constraint failed/);
    }
    await expect(db.runAsync('INSERT INTO quran_daily_goals VALUES (?, 3, 1000)', [today]))
      .rejects.toThrow(/CHECK constraint failed/);

    const firstLog = await logReadingPage(today, 1, 2, 1000, db);
    expect(firstLog).toEqual({
      logs: [{ dateKey: today, pageNumber: 1, loggedAt: 1000 }],
      goals: [{ dateKey: today, pageGoal: 2, updatedAt: 1000 }],
    });
    await expect(logReadingPage(today, 1, 4, 2000, db)).resolves.toEqual(firstLog);
    await expect(logReadingPage(today, 604, 4, 2000, db)).resolves.toEqual({
      logs: [...firstLog.logs, { dateKey: today, pageNumber: 604, loggedAt: 2000 }],
      goals: firstLog.goals,
    });
    await expect(setDailyGoalSnapshot(today, 4, 3000, db)).resolves.toEqual([
      { dateKey: today, pageGoal: 4, updatedAt: 3000 },
    ]);
    await expect(removeReadingPage(today, 604, db)).resolves.toEqual(firstLog.logs);

    const open = await setStreakPauseState(true, today, 1000, db);
    expect(open).toEqual([{ id: expect.any(Number), startDate: today, endDate: null, createdAt: 1000 }]);
    await expect(setStreakPauseState(true, today, 2000, db)).resolves.toEqual(open);
    await expect(setStreakPauseState(false, today, 3000, db)).resolves.toEqual([]);

    await logReadingPage('2026-12-17', 2, 2, 3500, db);
    await logReadingPage('2026-12-17', 3, 2, 3600, db);
    await setStreakPauseState(true, '2026-12-18', 4000, db);
    const closed = await setStreakPauseState(false, today, 5000, db);
    expect(closed).toEqual([
      { id: expect.any(Number), startDate: '2026-12-18', endDate: today, createdAt: 4000 },
    ]);
    await setStreakPauseState(true, '2026-12-23', 6000, db);
    await expect(setStreakPauseState(false, today, 7000, db)).resolves.toEqual(closed);
    await expect(getStreakPauses(db)).resolves.toEqual(closed);

    // Keep Dec 22 uncompleted so the Dec 23 scan only reaches Dec 17 if the resume day is protected.
    await removeReadingPage(today, 1, db);
    const trackerData = {
      logs: await getReadingLogs(db),
      goals: await getDailyGoals(db),
      pauses: await getStreakPauses(db),
      fallbackGoal: 2 as const,
    };
    expect(computeTrackerSummary({ ...trackerData, todayDateKey: today })).toMatchObject({
      activePause: null, isPausedToday: false, todayStatus: 'paused', currentStreak: 1,
    });
    expect(computeTrackerSummary({ ...trackerData, todayDateKey: '2026-12-23' }).currentStreak).toBe(1);
  });
});
