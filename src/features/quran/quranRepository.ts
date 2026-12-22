import { getQuranDatabase, type SqlBindValue, type SqlDatabase } from '@/lib/db';

import { buildSafeFtsQuery, buildSafeFtsQueryFromGroups, translationToColumn } from './ftsSanitizer';
import { expandSearchQuery } from './searchSynonyms';
import type {
  Ayah,
  AyahKey,
  QuranSearchHit,
  QuranTopic,
  QuranTranslationLang,
  RevelationType,
  Surah,
} from './types';

interface SurahRow {
  id: number;
  name_ar: string;
  name_latin: string;
  name_id: string;
  name_en: string;
  name_de: string;
  revelation_type: RevelationType;
  ayah_count: number;
  has_standalone_bismillah: number;
  bismillah_text: string | null;
}

interface AyahRow {
  id: number;
  surah_id: number;
  ayah_number: number;
  text_uthmani: string;
  bismillah_prefix_len: number;
  trans_id: string;
  trans_en: string;
  trans_de: string;
  juz: number;
  page: number;
}

interface TopicRow {
  id: string;
  category: QuranTopic['category'];
  review_status: QuranTopic['reviewStatus'];
  featured: number;
  title_id: string;
  title_en: string;
  title_de: string;
  keywords_id: string;
  keywords_en: string;
  keywords_de: string;
  sort_order: number;
}

export interface JuzStart {
  juz: number;
  surahId: number;
  ayahNumber: number;
  page: number;
}

interface SearchHitRow {
  id: number;
  surah_id: number;
  ayah_number: number;
  surah_name_latin: string;
  surah_name_ar: string;
  text_uthmani: string;
  bismillah_prefix_len: number;
  matched_translation: string;
  juz: number;
  page: number;
}

function mapSurahRow(row: SurahRow): Surah {
  return {
    id: row.id,
    nameAr: row.name_ar,
    nameLatin: row.name_latin,
    nameId: row.name_id,
    nameEn: row.name_en,
    nameDe: row.name_de,
    revelationType: row.revelation_type,
    ayahCount: row.ayah_count,
    hasStandaloneBismillah: row.has_standalone_bismillah === 1,
    bismillahText: row.bismillah_text,
  };
}

function mapAyahRow(row: AyahRow): Ayah {
  return {
    id: row.id,
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    textUthmani: row.text_uthmani,
    bismillahPrefixLen: row.bismillah_prefix_len,
    transId: row.trans_id,
    transEn: row.trans_en,
    transDe: row.trans_de,
    juz: row.juz,
    page: row.page,
  };
}

export function getSurahLocalizedMeaning(
  surah: Surah,
  lang: QuranTranslationLang,
): string {
  switch (lang) {
    case 'id':
      return surah.nameId;
    case 'en':
      return surah.nameEn;
    case 'de':
      return surah.nameDe;
  }
}

export function getTopicTitle(topic: QuranTopic, lang: QuranTranslationLang): string {
  switch (lang) {
    case 'id':
      return topic.titleId;
    case 'en':
      return topic.titleEn;
    case 'de':
      return topic.titleDe;
  }
}

export function getAyahTranslationText(
  ayah: Ayah,
  lang: QuranTranslationLang,
): string {
  switch (lang) {
    case 'id':
      return ayah.transId;
    case 'en':
      return ayah.transEn;
    case 'de':
      return ayah.transDe;
  }
}

/**
 * Normalizes transliterated surah names so user queries like "Al-Fatihah",
 * "Baqarah", "Tawbah", or "Yasin" match Tanzil's "Al-Faatiha", "Al-Baqara",
 * "At-Tawba", and "Yaseen".
 */
export interface QuranSearchPage {
  hits: QuranSearchHit[];
  totalCount: number;
  hasMore: boolean;
  expandedTerms: string[];
}

export interface SearchPageOptions {
  limit?: number;
  offset?: number;
  expandSynonyms?: boolean;
}

/**
 * Curated Indonesian and common transliteration aliases that differ from Tanzil's `tname`
 * spelling beyond vowel-length normalization (e.g. Kahfi vs Kahf, Taubah vs Tawba).
 */
export const SURAH_SEARCH_ALIASES: Readonly<Record<number, readonly string[]>> = {
  1: ['Al-Fatihah', 'Fatihah'],
  2: ['Al-Baqarah', 'Baqarah'],
  3: ['Ali Imran', 'Al Imran'],
  4: ['An-Nisa'],
  5: ['Al-Maidah', 'Maidah'],
  6: ['Al-Anam', 'Anam'],
  8: ['Al-Anfal'],
  9: ['At-Taubah', 'Taubah', 'At-Tawbah'],
  15: ['Al-Hijr'],
  16: ['An-Nahl'],
  17: ['Al-Isra'],
  18: ['Al-Kahfi', 'Kahfi'],
  21: ['Al-Anbiya'],
  22: ['Al-Hajj'],
  23: ['Al-Mukminun', 'Mukminun', 'Al-Muminun'],
  24: ['An-Nur'],
  26: ['Asy-Syuara'],
  32: ['As-Sajdah'],
  33: ['Al-Ahzab'],
  35: ['Fatir', 'Fathir'],
  36: ['Yasin', 'Ya Sin'],
  37: ['As-Shaffat', 'Ash-Shaffat'],
  38: ['Shad', 'Sad'],
  39: ['Az-Zumar'],
  40: ['Ghafir', 'Al-Mukmin'],
  41: ['Fushshilat', 'Fussilat'],
  42: ['Asy-Syura'],
  43: ['Az-Zukhruf'],
  44: ['Ad-Dukhan'],
  45: ['Al-Jatsiyah'],
  49: ['Al-Hujurat'],
  51: ['Adz-Dzariyat'],
  55: ['Ar-Rahman'],
  56: ['Al-Waqiah', 'Waqiah'],
  58: ['Al-Mujadalah', 'Al-Mujadilah'],
  59: ['Al-Hasyr'],
  60: ['Al-Mumtahanah'],
  61: ['As-Shaff', 'Ash-Shaff'],
  62: ['Al-Jumuah', 'Jumat'],
  63: ['Al-Munafiqun'],
  64: ['At-Taghabun'],
  65: ['At-Talaq', 'Ath-Thalaq'],
  67: ['Al-Mulk'],
  73: ['Al-Muzzammil', 'Muzammil'],
  74: ['Al-Muddatstsir', 'Al-Muddassir'],
  75: ['Al-Qiyamah'],
  76: ['Al-Insan', 'Ad-Dahr'],
  78: ['An-Naba'],
  79: ['An-Naziat'],
  83: ['Al-Muthaffifin', 'Al-Mutaffifin'],
  85: ['Al-Buruj'],
  86: ['At-Thariq', 'At-Tariq'],
  87: ['Al-Ala'],
  88: ['Al-Ghasyiyah'],
  90: ['Al-Balad'],
  91: ['Asy-Syams'],
  92: ['Al-Lail'],
  93: ['Ad-Dhuha', 'Adh-Dhuha'],
  94: ['Al-Insyirah', 'Asy-Syarh', 'Al-Syarh'],
  95: ['At-Tin'],
  96: ['Al-Alaq'],
  97: ['Al-Qadr'],
  98: ['Al-Bayyinah'],
  99: ['Az-Zalzalah', 'Al-Zalzalah'],
  100: ['Al-Adiyat'],
  101: ['Al-Qariah'],
  102: ['At-Takatsur'],
  103: ['Al-Ashr'],
  104: ['Al-Humazah'],
  105: ['Al-Fil'],
  106: ['Al-Quraisy', 'Quraisy'],
  107: ['Al-Maun'],
  108: ['Al-Kautsar', 'Kautsar'],
  109: ['Al-Kafirun'],
  110: ['An-Nashr', 'An-Nasr'],
  111: ['Al-Lahab', 'Al-Masad'],
  112: ['Al-Ikhlas'],
  113: ['Al-Falaq'],
  114: ['An-Nas'],
};

export function normalizeSurahSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/ii+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/uu+/g, 'u')
    .replace(/h$/, '');
}

export function searchSurahsLocal(surahs: Surah[], rawQuery: string): Surah[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return surahs;
  }
  const lower = trimmed.toLowerCase();
  const normalized = normalizeSurahSearchText(trimmed);
  const numericQuery = /^\d+$/.test(trimmed) ? Number(trimmed) : null;

  return surahs.filter((surah) => {
    if (numericQuery !== null && surah.id === numericQuery) {
      return true;
    }
    if (surah.nameAr.includes(trimmed)) {
      return true;
    }
    const aliases = SURAH_SEARCH_ALIASES[surah.id] ?? [];
    if (
      surah.nameId.toLowerCase().includes(lower) ||
      surah.nameEn.toLowerCase().includes(lower) ||
      surah.nameDe.toLowerCase().includes(lower) ||
      surah.nameLatin.toLowerCase().includes(lower) ||
      aliases.some((alias) => alias.toLowerCase().includes(lower))
    ) {
      return true;
    }
    if (normalized.length > 0) {
      return (
        normalizeSurahSearchText(surah.nameLatin).includes(normalized) ||
        normalizeSurahSearchText(surah.nameId).includes(normalized) ||
        normalizeSurahSearchText(surah.nameEn).includes(normalized) ||
        normalizeSurahSearchText(surah.nameDe).includes(normalized) ||
        aliases.some((alias) => normalizeSurahSearchText(alias).includes(normalized))
      );
    }
    return false;
  });
}

export async function getAllSurahs(database?: SqlDatabase): Promise<Surah[]> {
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<SurahRow>(
    `SELECT
       id, name_ar, name_latin, name_id, name_en, name_de,
       revelation_type, ayah_count, has_standalone_bismillah, bismillah_text
     FROM surahs
     ORDER BY id ASC`,
  );
  return rows.map(mapSurahRow);
}

export async function getSurahById(
  surahId: number,
  database?: SqlDatabase,
): Promise<Surah | null> {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return null;
  }
  const db = database ?? (await getQuranDatabase());
  const row = await db.getFirstAsync<SurahRow>(
    `SELECT
       id, name_ar, name_latin, name_id, name_en, name_de,
       revelation_type, ayah_count, has_standalone_bismillah, bismillah_text
     FROM surahs
     WHERE id = ?`,
    [surahId],
  );
  return row ? mapSurahRow(row) : null;
}

export async function getAyahsBySurah(
  surahId: number,
  database?: SqlDatabase,
): Promise<Ayah[]> {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return [];
  }
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<AyahRow>(
    `SELECT
       id, surah_id, ayah_number, text_uthmani, bismillah_prefix_len,
       trans_id, trans_en, trans_de, juz, page
     FROM ayahs
     WHERE surah_id = ?
     ORDER BY ayah_number ASC`,
    [surahId],
  );
  return rows.map(mapAyahRow);
}

const KEY_BATCH_SIZE = 200;

export async function getAyahsByKeys(
  keys: readonly AyahKey[],
  database?: SqlDatabase,
): Promise<Ayah[]> {
  if (keys.length === 0) {
    return [];
  }
  const db = database ?? (await getQuranDatabase());
  const result: Ayah[] = [];

  for (let offset = 0; offset < keys.length; offset += KEY_BATCH_SIZE) {
    const chunk = keys.slice(offset, offset + KEY_BATCH_SIZE);
    const clauses = chunk.map(() => '(surah_id = ? AND ayah_number = ?)').join(' OR ');
    const params: SqlBindValue[] = [];
    for (const key of chunk) {
      params.push(key.surahId, key.ayahNumber);
    }
    const rows = await db.getAllAsync<AyahRow>(
      `SELECT
         id, surah_id, ayah_number, text_uthmani, bismillah_prefix_len,
         trans_id, trans_en, trans_de, juz, page
       FROM ayahs
       WHERE ${clauses}`,
      params,
    );
    for (const row of rows) {
      result.push(mapAyahRow(row));
    }
  }

  return result;
}

function parseTopicKeywords(raw: string): string[] {
  try {
    const keywords: unknown = JSON.parse(raw);
    if (Array.isArray(keywords)) {
      return keywords.filter((keyword): keyword is string => typeof keyword === 'string');
    }
  } catch {
    // Older keyword values may be comma-separated.
  }
  return raw.split(',').map((keyword) => keyword.trim()).filter(Boolean);
}

function mapTopicRow(row: TopicRow): QuranTopic {
  return {
    id: row.id,
    category: row.category,
    reviewStatus: row.review_status,
    featured: row.featured === 1,
    titleId: row.title_id,
    titleEn: row.title_en,
    titleDe: row.title_de,
    keywordsId: parseTopicKeywords(row.keywords_id),
    keywordsEn: parseTopicKeywords(row.keywords_en),
    keywordsDe: parseTopicKeywords(row.keywords_de),
    sortOrder: row.sort_order,
  };
}

export async function getAllTopics(database?: SqlDatabase): Promise<QuranTopic[]> {
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<TopicRow>('SELECT * FROM topics ORDER BY sort_order ASC, id ASC');
  return rows.map(mapTopicRow);
}

export async function getFeaturedTopics(database?: SqlDatabase): Promise<QuranTopic[]> {
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<TopicRow>(
    'SELECT * FROM topics WHERE featured = 1 ORDER BY sort_order ASC, id ASC',
  );
  return rows.map(mapTopicRow);
}

export async function getTopicById(
  topicId: string,
  database?: SqlDatabase,
): Promise<QuranTopic | null> {
  const db = database ?? (await getQuranDatabase());
  const row = await db.getFirstAsync<TopicRow>('SELECT * FROM topics WHERE id = ?', [topicId]);
  return row ? mapTopicRow(row) : null;
}

export async function getTopicAyahs(topicId: string, database?: SqlDatabase): Promise<Ayah[]> {
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<AyahRow>(
    `SELECT a.*
     FROM topic_ayahs ta
     JOIN ayahs a ON a.surah_id = ta.surah_id AND a.ayah_number = ta.ayah_number
     WHERE ta.topic_id = ?
     ORDER BY ta.sort_order ASC, ta.surah_id ASC, ta.ayah_number ASC`,
    [topicId],
  );
  return rows.map(mapAyahRow);
}

function foldTopicSearchText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function searchTopicsLocal(topics: readonly QuranTopic[], rawQuery: string): QuranTopic[] {
  const query = foldTopicSearchText(rawQuery.trim());
  if (!query) {
    return [...topics];
  }

  return topics.filter((topic) =>
    [
      topic.titleId, topic.titleEn, topic.titleDe,
      ...topic.keywordsId, ...topic.keywordsEn, ...topic.keywordsDe,
    ].some((value) => foldTopicSearchText(value).includes(query)),
  );
}

const AYAH_PAGE_QUERY = `SELECT
  id, surah_id, ayah_number, text_uthmani, bismillah_prefix_len,
  trans_id, trans_en, trans_de, juz, page
  FROM ayahs
  WHERE page = ?
  ORDER BY surah_id ASC, ayah_number ASC`;

function isMushafPage(page: number): boolean {
  return Number.isInteger(page) && page >= 1 && page <= 604;
}

export async function getAyahsByPage(page: number, database?: SqlDatabase): Promise<Ayah[]> {
  if (!isMushafPage(page)) {
    return [];
  }
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<AyahRow>(AYAH_PAGE_QUERY, [page]);
  return rows.map(mapAyahRow);
}

export async function getFirstAyahOfPage(
  page: number,
  database?: SqlDatabase,
): Promise<Ayah | null> {
  if (!isMushafPage(page)) {
    return null;
  }
  const db = database ?? (await getQuranDatabase());
  const row = await db.getFirstAsync<AyahRow>(`${AYAH_PAGE_QUERY} LIMIT 1`, [page]);
  return row ? mapAyahRow(row) : null;
}

export async function getPageStartForSurah(
  surahId: number,
  database?: SqlDatabase,
): Promise<number | null> {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return null;
  }
  const db = database ?? (await getQuranDatabase());
  const row = await db.getFirstAsync<{ page: number }>(
    'SELECT page FROM ayahs WHERE surah_id = ? AND ayah_number = 1',
    [surahId],
  );
  return row?.page ?? null;
}

export async function getPageStartForJuz(juz: number, database?: SqlDatabase): Promise<number | null> {
  if (!Number.isInteger(juz) || juz < 1 || juz > 30) {
    return null;
  }
  const db = database ?? (await getQuranDatabase());
  const row = await db.getFirstAsync<{ page: number }>(
    'SELECT page FROM ayahs WHERE juz = ? ORDER BY id ASC LIMIT 1',
    [juz],
  );
  return row?.page ?? null;
}

export async function getAllJuzStarts(database?: SqlDatabase): Promise<JuzStart[]> {
  const db = database ?? (await getQuranDatabase());
  const rows = await db.getAllAsync<Pick<AyahRow, 'juz' | 'surah_id' | 'ayah_number' | 'page'>>(
    `SELECT juz, surah_id, ayah_number, page
     FROM ayahs
     WHERE id IN (SELECT MIN(id) FROM ayahs GROUP BY juz)
     ORDER BY juz ASC`,
  );
  return rows.map((row) => ({
    juz: row.juz,
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    page: row.page,
  }));
}

export async function searchAyahsFtsPage(
  rawQuery: string,
  lang: QuranTranslationLang,
  options: SearchPageOptions = {},
  database?: SqlDatabase,
): Promise<QuranSearchPage> {
  const expansion = options.expandSynonyms === false ? null : expandSearchQuery(rawQuery, lang);
  const expandedTerms = expansion?.expandedTerms ?? [];
  const safeMatch = expansion
    ? buildSafeFtsQueryFromGroups(expansion.termGroups, lang)
    : buildSafeFtsQuery(rawQuery, lang);
  if (!safeMatch) {
    return { hits: [], totalCount: 0, hasMore: false, expandedTerms };
  }
  const safeLimit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 50)));
  const safeOffset = Math.max(0, Math.floor(options.offset ?? 0));
  const column = translationToColumn(lang);
  const db = database ?? (await getQuranDatabase());

  const countRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM ayahs_fts WHERE ayahs_fts MATCH ?',
    [safeMatch],
  );
  const totalCount = countRow?.count ?? 0;

  if (totalCount === 0 || safeOffset >= totalCount) {
    return { hits: [], totalCount, hasMore: false, expandedTerms };
  }

  const rows = await db.getAllAsync<SearchHitRow>(
    `SELECT
       a.id,
       a.surah_id,
       a.ayah_number,
       s.name_latin AS surah_name_latin,
       s.name_ar AS surah_name_ar,
       a.text_uthmani,
       a.bismillah_prefix_len,
       a.${column} AS matched_translation,
       a.juz,
       a.page
     FROM ayahs_fts
     JOIN ayahs a ON a.id = ayahs_fts.rowid
     JOIN surahs s ON s.id = a.surah_id
     WHERE ayahs_fts MATCH ?
     ORDER BY a.surah_id ASC, a.ayah_number ASC
     LIMIT ? OFFSET ?`,
    [safeMatch, safeLimit, safeOffset],
  );

  const hits: QuranSearchHit[] = rows.map((row) => ({
    id: row.id,
    surahId: row.surah_id,
    ayahNumber: row.ayah_number,
    surahNameLatin: row.surah_name_latin,
    surahNameAr: row.surah_name_ar,
    textUthmani: row.text_uthmani,
    bismillahPrefixLen: row.bismillah_prefix_len,
    matchedTranslation: row.matched_translation,
    language: lang,
    juz: row.juz,
    page: row.page,
  }));

  return {
    hits,
    totalCount,
    hasMore: safeOffset + hits.length < totalCount,
    expandedTerms,
  };
}

export async function searchAyahsFts(
  rawQuery: string,
  lang: QuranTranslationLang,
  limit = 50,
  database?: SqlDatabase,
): Promise<QuranSearchHit[]> {
  const page = await searchAyahsFtsPage(rawQuery, lang, { limit, offset: 0 }, database);
  return page.hits;
}
