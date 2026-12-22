import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  TANZIL_BISMILLAH_SHADDAH,
  TANZIL_BISMILLAH_STANDARD,
  detectBismillahPrefixLength,
  isOfficialTanzilBismillah,
} from '../src/features/quran/bismillah';
import { SURAH_NAMES_LOCALIZED } from './data/surah-names-localized';

export const TANZIL_URLS = {
  uthmaniXml:
    'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=xml&agree=true',
  metadataXml: 'https://tanzil.net/res/text/metadata/quran-data.xml',
  transId: 'https://tanzil.net/trans/id.indonesian',
  transEn: 'https://tanzil.net/trans/en.sahih',
  transDe: 'https://tanzil.net/trans/de.bubenheim',
} as const;

export const MAX_QURAN_DB_BYTES = 14 * 1024 * 1024;
export const FTS_TOKENIZER = 'unicode61 remove_diacritics 2';

export const EXPECTED_TANZIL_SHA256 = {
  uthmaniXml: '203f0f1bf3158b1e5be4ab9f8f6870e570aab6d9a626fe6192a70b75d4afe0fd',
  metadataXml: '8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a',
  transId: '70428e875c50c3c42d3829654d2bd386e146f0fa68cc20c34fdd4ea3b53e21a8',
  transEn: 'a1778a1a56695d9b59ae910809ec46d9f4a55f05961de51cd56e6ebcf9040883',
  transDe: '3c3c12c0189280e83eb52a2bbfd9d685bef16ffa9f4a307037367fe6dd00b958',
} as const;

export interface ParsedXmlAyah {
  surahId: number;
  ayahNumber: number;
  textUthmani: string;
  bismillah: string | null;
  bismillahPrefixLen: number;
}

export interface ParsedXmlSurah {
  id: number;
  nameAr: string;
  hasStandaloneBismillah: boolean;
  bismillahText: string | null;
  ayahs: ParsedXmlAyah[];
}

export interface ParsedSurahMeta {
  id: number;
  ayahCount: number;
  start: number;
  nameAr: string;
  nameLatin: string;
  nameEn: string;
  revelationType: 'Meccan' | 'Medinan';
}

export interface PositionMarker {
  index: number;
  surahId: number;
  ayahNumber: number;
}

export interface ParsedMetadataXml {
  surahs: Map<number, ParsedSurahMeta>;
  juzs: PositionMarker[];
  pages: PositionMarker[];
}

export interface ParsedTranslation {
  verses: Map<string, string>;
  versionInfo: string;
}

export function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function assertNoUnresolvedEntities(value: string, context: string): void {
  if (/&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/.test(value)) {
    throw new Error(`Unexpected XML entity in ${context}: ${value}`);
  }
}

export function parseQuranUthmaniXml(xml: string): {
  surahs: ParsedXmlSurah[];
  matchedBismillahCount: number;
  totalAyahs: number;
} {
  const surahs: ParsedXmlSurah[] = [];
  let matchedBismillahCount = 0;
  let totalAyahs = 0;

  const suraRe = /<sura\s+index="(\d+)"\s+name="([^"]+)">([\s\S]*?)<\/sura>/g;
  let sm: RegExpExecArray | null;
  while ((sm = suraRe.exec(xml)) !== null) {
    const surahId = Number(sm[1]);
    const nameAr = sm[2] ?? '';
    const body = sm[3] ?? '';
    assertNoUnresolvedEntities(nameAr, `sura ${surahId} name`);

    const ayahs: ParsedXmlAyah[] = [];
    let surahBismillah: string | null = null;
    const ayaRe =
      /<aya\s+index="(\d+)"\s+text="([^"]+)"(?:\s+bismillah="([^"]+)")?\s*\/>/g;
    let am: RegExpExecArray | null;
    while ((am = ayaRe.exec(body)) !== null) {
      const ayahNumber = Number(am[1]);
      const textUthmani = am[2] ?? '';
      const bismillah = am[3] ?? null;
      assertNoUnresolvedEntities(textUthmani, `${surahId}:${ayahNumber} text`);
      if (bismillah !== null) {
        assertNoUnresolvedEntities(bismillah, `${surahId}:${ayahNumber} bismillah`);
        if (ayahNumber !== 1 || surahId === 1 || surahId === 9) {
          throw new Error(
            `Unexpected bismillah attribute on ${surahId}:${ayahNumber}`,
          );
        }
        if (!isOfficialTanzilBismillah(bismillah)) {
          throw new Error(
            `Unrecognized Tanzil bismillah variant on ${surahId}:${ayahNumber}: ${JSON.stringify(bismillah)}`,
          );
        }
        const expectedVariant =
          surahId === 95 || surahId === 97
            ? TANZIL_BISMILLAH_SHADDAH
            : TANZIL_BISMILLAH_STANDARD;
        if (bismillah !== expectedVariant) {
          throw new Error(
            `Unexpected Tanzil bismillah variant on ${surahId}:${ayahNumber}: expected ${JSON.stringify(expectedVariant)}, got ${JSON.stringify(bismillah)}`,
          );
        }
        matchedBismillahCount += 1;
        surahBismillah = bismillah;
      } else if (ayahNumber === 1 && surahId !== 1 && surahId !== 9) {
        throw new Error(`Missing bismillah attribute on ${surahId}:1`);
      }

      if (
        !(surahId === 1 && ayahNumber === 1) &&
        (textUthmani.startsWith(TANZIL_BISMILLAH_STANDARD) ||
          textUthmani.startsWith(TANZIL_BISMILLAH_SHADDAH))
      ) {
        throw new Error(
          `Duplicate leading Bismillah found in ayah text on ${surahId}:${ayahNumber}`,
        );
      }

      ayahs.push({
        surahId,
        ayahNumber,
        textUthmani,
        bismillah,
        bismillahPrefixLen: 0,
      });
      totalAyahs += 1;
    }

    surahs.push({
      id: surahId,
      nameAr,
      hasStandaloneBismillah: surahBismillah !== null,
      bismillahText: surahBismillah,
      ayahs,
    });
  }

  assert.equal(surahs.length, 114, `Expected 114 surahs, got ${surahs.length}`);
  assert.equal(totalAyahs, 6236, `Expected 6236 ayahs, got ${totalAyahs}`);
  assert.equal(
    matchedBismillahCount,
    112,
    `Expected matchedBismillahCount === 112, got ${matchedBismillahCount}`,
  );

  // Critical integrity assertions for Surahs 1, 2, 9, 27:30, 95, 97.
  const byId = new Map(surahs.map((s) => [s.id, s]));
  const s1 = byId.get(1);
  assert.ok(s1 && s1.ayahs.length === 7 && !s1.hasStandaloneBismillah);
  assert.equal(s1.ayahs[0]?.textUthmani, TANZIL_BISMILLAH_STANDARD);

  const s2 = byId.get(2);
  assert.ok(s2 && s2.hasStandaloneBismillah && s2.bismillahText === TANZIL_BISMILLAH_STANDARD);
  assert.equal(s2.ayahs[0]?.textUthmani, '\u0627\u0644\u0653\u0645\u0653');

  const s9 = byId.get(9);
  assert.ok(s9 && !s9.hasStandaloneBismillah && s9.bismillahText === null);
  assert.ok(s9.ayahs[0]?.textUthmani.startsWith('\u0628\u064e\u0631\u064e\u0627\u0653\u0621\u064e\u0629\u064c'));

  const s27a30 = byId.get(27)?.ayahs.find((a) => a.ayahNumber === 30);
  assert.ok(s27a30 && s27a30.textUthmani.includes(TANZIL_BISMILLAH_STANDARD));
  assert.equal(s27a30.bismillahPrefixLen, 0);

  const s95 = byId.get(95);
  assert.ok(s95 && s95.hasStandaloneBismillah && s95.bismillahText === TANZIL_BISMILLAH_SHADDAH);
  assert.equal(
    s95.ayahs[0]?.textUthmani,
    '\u0648\u064e\u0671\u0644\u062a\u0651\u0650\u064a\u0646\u0650 \u0648\u064e\u0671\u0644\u0632\u0651\u064e\u064a\u0652\u062a\u064f\u0648\u0646\u0650',
  );

  const s97 = byId.get(97);
  assert.ok(s97 && s97.hasStandaloneBismillah && s97.bismillahText === TANZIL_BISMILLAH_SHADDAH);
  assert.equal(
    s97.ayahs[0]?.textUthmani,
    '\u0625\u0650\u0646\u0651\u064e\u0627\u0653 \u0623\u064e\u0646\u0632\u064e\u0644\u0652\u0646\u064e\u0670\u0647\u064f \u0641\u0650\u0649 \u0644\u064e\u064a\u0652\u0644\u064e\u0629\u0650 \u0671\u0644\u0652\u0642\u064e\u062f\u0652\u0631\u0650',
  );

  return { surahs, matchedBismillahCount, totalAyahs };
}

/**
 * Defensive plain `.txt` Tanzil parser (`surah|ayah|text`) keeping `textUthmani`
 * verbatim and recording `bismillahPrefixLen` for the exact 2 official Tanzil v1.1
 * Bismillah variants (110 standard + 2 shaddah on Surahs 95 & 97).
 */
export function parseQuranUthmaniTxt(txt: string): {
  ayahs: ParsedXmlAyah[];
  matchedBismillahCount: number;
} {
  const ayahs: ParsedXmlAyah[] = [];
  let matchedBismillahCount = 0;

  for (const rawLine of txt.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const p1 = rawLine.indexOf('|');
    const p2 = rawLine.indexOf('|', p1 + 1);
    if (p1 === -1 || p2 === -1) continue;

    const surahId = Number(rawLine.slice(0, p1));
    const ayahNumber = Number(rawLine.slice(p1 + 1, p2));
    const textUthmani = rawLine.slice(p2 + 1);
    const bismillahPrefixLen = detectBismillahPrefixLength(
      surahId,
      ayahNumber,
      textUthmani,
    );
    if (ayahNumber === 1 && surahId !== 1 && surahId !== 9) {
      if (bismillahPrefixLen === 0) {
        throw new Error(`Missing expected Bismillah prefix on ${surahId}:1`);
      }
      const matchedPrefix = textUthmani.slice(0, bismillahPrefixLen).trimEnd();
      const expectedVariant =
        surahId === 95 || surahId === 97
          ? TANZIL_BISMILLAH_SHADDAH
          : TANZIL_BISMILLAH_STANDARD;
      if (matchedPrefix !== expectedVariant) {
        throw new Error(
          `Unexpected Bismillah prefix variant on ${surahId}:1: expected ${JSON.stringify(expectedVariant)}, got ${JSON.stringify(matchedPrefix)}`,
        );
      }
    }
    if (bismillahPrefixLen > 0) {
      matchedBismillahCount += 1;
    }
    ayahs.push({
      surahId,
      ayahNumber,
      textUthmani,
      bismillah:
        bismillahPrefixLen > 0
          ? textUthmani.slice(0, bismillahPrefixLen).trimEnd()
          : null,
      bismillahPrefixLen,
    });
  }

  assert.equal(ayahs.length, 6236, `Expected 6236 ayahs, got ${ayahs.length}`);
  assert.equal(
    matchedBismillahCount,
    112,
    `Expected matchedBismillahCount === 112, got ${matchedBismillahCount}`,
  );
  return { ayahs, matchedBismillahCount };
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(raw)) !== null) {
    const key = m[1];
    const value = m[2];
    if (key !== undefined && value !== undefined) {
      attrs[key] = value;
    }
  }
  return attrs;
}

export function parseQuranMetadataXml(xml: string): ParsedMetadataXml {
  const surahs = new Map<number, ParsedSurahMeta>();
  const surasBlock = /<suras[^>]*>([\s\S]*?)<\/suras>/.exec(xml)?.[1];
  assert.ok(surasBlock, 'Missing <suras> block in quran-data.xml');

  const suraRe = /<sura\s+([^>]+)\/>/g;
  let sm: RegExpExecArray | null;
  while ((sm = suraRe.exec(surasBlock)) !== null) {
    const attrs = parseAttributes(sm[1] ?? '');
    const id = Number(attrs.index);
    const type = attrs.type === 'Medinan' ? 'Medinan' : 'Meccan';
    if (attrs.type !== 'Meccan' && attrs.type !== 'Medinan') {
      throw new Error(`Invalid revelation type for surah ${id}: ${attrs.type}`);
    }
    const nameEn = attrs.ename ?? '';
    const nameLatin = attrs.tname ?? '';
    const nameAr = attrs.name ?? '';
    assertNoUnresolvedEntities(nameEn, `metadata sura ${id} ename`);
    assertNoUnresolvedEntities(nameLatin, `metadata sura ${id} tname`);
    surahs.set(id, {
      id,
      ayahCount: Number(attrs.ayas),
      start: Number(attrs.start),
      nameAr,
      nameLatin,
      nameEn,
      revelationType: type,
    });
  }
  assert.equal(surahs.size, 114, `Expected 114 surah metadata entries, got ${surahs.size}`);

  const parseMarkers = (tag: 'juzs' | 'pages', itemTag: 'juz' | 'page', expected: number) => {
    const block = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`).exec(xml)?.[1];
    assert.ok(block, `Missing <${tag}> block in quran-data.xml`);
    const markers: PositionMarker[] = [];
    const itemRe = new RegExp(`<${itemTag}\\s+([^>]+)\\/>`, 'g');
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(block)) !== null) {
      const attrs = parseAttributes(m[1] ?? '');
      markers.push({
        index: Number(attrs.index),
        surahId: Number(attrs.sura),
        ayahNumber: Number(attrs.aya),
      });
    }
    assert.equal(
      markers.length,
      expected,
      `Expected ${expected} ${itemTag} markers, got ${markers.length}`,
    );
    return markers;
  };

  return {
    surahs,
    juzs: parseMarkers('juzs', 'juz', 30),
    pages: parseMarkers('pages', 'page', 604),
  };
}

function compareSurahAyah(
  aSurah: number,
  aAyah: number,
  bSurah: number,
  bAyah: number,
): number {
  if (aSurah !== bSurah) return aSurah - bSurah;
  return aAyah - bAyah;
}

function resolveMarkerIndex(
  markers: PositionMarker[],
  surahId: number,
  ayahNumber: number,
): number {
  let active = markers[0]?.index ?? 1;
  for (const marker of markers) {
    if (compareSurahAyah(surahId, ayahNumber, marker.surahId, marker.ayahNumber) >= 0) {
      active = marker.index;
    } else {
      break;
    }
  }
  return active;
}

export function parseTanzilTranslation(txt: string, label: string): ParsedTranslation {
  const verses = new Map<string, string>();
  let idLine = label;
  let lastUpdate = 'unknown';

  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const idMatch = /^#\s*ID:\s*(.+)$/i.exec(line);
      if (idMatch?.[1]) idLine = idMatch[1].trim();
      const updateMatch = /^#\s*Last Update:\s*(.+)$/i.exec(line);
      if (updateMatch?.[1]) lastUpdate = updateMatch[1].trim();
      continue;
    }
    const p1 = line.indexOf('|');
    const p2 = line.indexOf('|', p1 + 1);
    if (p1 === -1 || p2 === -1) {
      throw new Error(`Malformed line in translation ${label}: ${line}`);
    }
    const surahId = Number(line.slice(0, p1));
    const ayahNumber = Number(line.slice(p1 + 1, p2));
    const text = line.slice(p2 + 1).trim();
    if (!Number.isInteger(surahId) || !Number.isInteger(ayahNumber) || !text) {
      throw new Error(`Invalid entry in translation ${label}: ${line}`);
    }
    const key = `${surahId}:${ayahNumber}`;
    if (verses.has(key)) {
      throw new Error(`Duplicate key ${key} in translation ${label}`);
    }
    verses.set(key, text);
  }

  assert.equal(verses.size, 6236, `Expected 6236 verses in ${label}, got ${verses.size}`);
  return { verses, versionInfo: `${idLine} (${lastUpdate})` };
}

function validateLocalizedSurahNames(): void {
  for (let id = 1; id <= 114; id += 1) {
    const entry = SURAH_NAMES_LOCALIZED[id];
    assert.ok(entry, `Missing localized surah meaning for surah ${id}`);
    assert.ok(entry.id.trim().length > 0, `Empty ID meaning for surah ${id}`);
    assert.ok(entry.de.trim().length > 0, `Empty DE meaning for surah ${id}`);
  }
  assert.equal(Object.keys(SURAH_NAMES_LOCALIZED).length, 114);
}

const TOPIC_CATEGORIES = ['prophets', 'rulings', 'character', 'dua', 'faith'] as const;
const TOPIC_LOCALES = ['id', 'en', 'de'] as const;
const TOPICS_FILE = path.join(__dirname, 'data', 'quran-topics.json');
const MIN_TOPICS = 60;
const MAX_TOPICS = 80;

export interface RawTopicEntry {
  id: string;
  category: (typeof TOPIC_CATEGORIES)[number];
  reviewStatus: 'ai-draft' | 'verified';
  featured: boolean;
  title: Record<(typeof TOPIC_LOCALES)[number], string>;
  keywords: Record<(typeof TOPIC_LOCALES)[number], string[]>;
  ayahs: [number, number][];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateTopicsFile(raw: unknown, validAyahKeys: ReadonlySet<string>): RawTopicEntry[] {
  assert.ok(
    Array.isArray(raw) && raw.length >= MIN_TOPICS && raw.length <= MAX_TOPICS,
    `Expected ${MIN_TOPICS}..${MAX_TOPICS} topics`,
  );

  const entries: unknown[] = raw;
  const ids = new Set<string>();
  for (const [index, topic] of entries.entries()) {
    assert.ok(isRecord(topic), `Invalid topic at index ${index}`);
    const { id, category, reviewStatus, featured, title, keywords, ayahs } = topic;
    assert.ok(typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id), `Invalid topic id at index ${index}`);
    assert.ok(!ids.has(id), `Duplicate topic id: ${id}`);
    ids.add(id);
    assert.ok(TOPIC_CATEGORIES.some((value) => value === category), `Invalid category for topic ${id}`);
    assert.ok(reviewStatus === 'ai-draft' || reviewStatus === 'verified', `Invalid reviewStatus for topic ${id}`);
    assert.equal(typeof featured, 'boolean', `Invalid featured flag for topic ${id}`);
    assert.ok(isRecord(title) && isRecord(keywords), `Missing localized titles or keywords for topic ${id}`);

    for (const locale of TOPIC_LOCALES) {
      const terms: unknown = keywords[locale];
      assert.ok(isNonBlank(title[locale]), `Invalid ${locale} title for topic ${id}`);
      assert.ok(
        Array.isArray(terms) && terms.length > 0 && terms.every(isNonBlank),
        `Invalid ${locale} keywords for topic ${id}`,
      );
    }

    assert.ok(Array.isArray(ayahs) && ayahs.length >= 2, `Expected at least two ayahs for topic ${id}`);
    const seenAyahs = new Set<string>();
    for (const pair of ayahs) {
      assert.ok(Array.isArray(pair) && pair.length === 2 && pair.every(Number.isInteger), `Invalid ayah pair for topic ${id}`);
      const key = pair.join(':');
      assert.ok(validAyahKeys.has(key), `Invalid ayah ${key} for topic ${id}`);
      assert.ok(!seenAyahs.has(key), `Duplicate ayah ${key} for topic ${id}`);
      seenAyahs.add(key);
    }
  }

  return raw as RawTopicEntry[];
}

export interface BuildQuranDbInput {
  uthmaniXml: Buffer;
  metadataXml: Buffer;
  transId: Buffer;
  transEn: Buffer;
  transDe: Buffer;
  outPath: string;
  schemaVersion?: number;
  topicsJson?: Buffer;
  expectedSha256?: Partial<Record<keyof typeof EXPECTED_TANZIL_SHA256, string>> | null;
}

export interface BuildQuranDbResult {
  outPath: string;
  sizeBytes: number;
  sha256: {
    uthmaniXml: string;
    metadataXml: string;
    transId: string;
    transEn: string;
    transDe: string;
    outputDb: string;
  };
  surahCount: number;
  ayahCount: number;
  matchedBismillahCount: number;
  ftsTokenizer: string;
  sampleHits: {
    sabarId: number;
    patienceEn: number;
    geduldDe: number;
  };
}

export function verifySourceHashes(
  actual: Record<keyof typeof EXPECTED_TANZIL_SHA256, string>,
  expected: Partial<Record<keyof typeof EXPECTED_TANZIL_SHA256, string>> | null | undefined,
): void {
  if (expected === null) {
    return;
  }
  const pinned = expected ?? EXPECTED_TANZIL_SHA256;
  for (const key of Object.keys(pinned) as (keyof typeof EXPECTED_TANZIL_SHA256)[]) {
    const expectedHash = pinned[key];
    if (!expectedHash) continue;
    if (actual[key] !== expectedHash) {
      throw new Error(
        `SHA-256 mismatch for ${key}: expected ${expectedHash}, got ${actual[key]}. Pass --allow-unverified-sources only when intentionally updating pinned Tanzil sources.`,
      );
    }
  }
}

export function buildQuranDatabase(input: BuildQuranDbInput): BuildQuranDbResult {
  validateLocalizedSurahNames();
  const schemaVersion = input.schemaVersion ?? 2;

  const sha256 = {
    uthmaniXml: sha256Hex(input.uthmaniXml),
    metadataXml: sha256Hex(input.metadataXml),
    transId: sha256Hex(input.transId),
    transEn: sha256Hex(input.transEn),
    transDe: sha256Hex(input.transDe),
    outputDb: '',
  };

  verifySourceHashes(sha256, input.expectedSha256);

  const parsedText = parseQuranUthmaniXml(input.uthmaniXml.toString('utf8'));
  const topicsJson = schemaVersion >= 2 ? input.topicsJson ?? fs.readFileSync(TOPICS_FILE) : undefined;
  const topics = topicsJson && validateTopicsFile(
    JSON.parse(topicsJson.toString('utf8')),
    new Set(parsedText.surahs.flatMap(({ id, ayahs }) => ayahs.map(({ ayahNumber }) => `${id}:${ayahNumber}`))),
  );
  const metadata = parseQuranMetadataXml(input.metadataXml.toString('utf8'));
  const transId = parseTanzilTranslation(input.transId.toString('utf8'), 'id.indonesian');
  const transEn = parseTanzilTranslation(input.transEn.toString('utf8'), 'en.sahih');
  const transDe = parseTanzilTranslation(input.transDe.toString('utf8'), 'de.bubenheim');

  fs.mkdirSync(path.dirname(input.outPath), { recursive: true });
  const tempPath = `${input.outPath}.tmp`;
  if (fs.existsSync(tempPath)) {
    fs.unlinkSync(tempPath);
  }

  const db = new DatabaseSync(tempPath);
  try {
    db.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA foreign_keys = ON;
      PRAGMA page_size = 4096;

      CREATE TABLE surahs (
        id INTEGER PRIMARY KEY,
        name_ar TEXT NOT NULL,
        name_latin TEXT NOT NULL,
        name_id TEXT NOT NULL,
        name_en TEXT NOT NULL,
        name_de TEXT NOT NULL,
        revelation_type TEXT NOT NULL CHECK (revelation_type IN ('Meccan', 'Medinan')),
        ayah_count INTEGER NOT NULL,
        has_standalone_bismillah INTEGER NOT NULL CHECK (has_standalone_bismillah IN (0, 1)),
        bismillah_text TEXT
      );

      CREATE TABLE ayahs (
        id INTEGER PRIMARY KEY,
        surah_id INTEGER NOT NULL,
        ayah_number INTEGER NOT NULL,
        text_uthmani TEXT NOT NULL,
        bismillah_prefix_len INTEGER NOT NULL DEFAULT 0,
        trans_id TEXT NOT NULL,
        trans_en TEXT NOT NULL,
        trans_de TEXT NOT NULL,
        juz INTEGER NOT NULL,
        page INTEGER NOT NULL,
        UNIQUE (surah_id, ayah_number),
        FOREIGN KEY (surah_id) REFERENCES surahs(id)
      );

      CREATE INDEX idx_ayahs_surah_ayah ON ayahs (surah_id, ayah_number);

      CREATE VIRTUAL TABLE ayahs_fts USING fts5(
        trans_id,
        trans_en,
        trans_de,
        content='ayahs',
        content_rowid='id',
        tokenize='${FTS_TOKENIZER}'
      );

      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    if (topics) {
      db.exec(`
        CREATE INDEX idx_ayahs_page ON ayahs (page, surah_id, ayah_number);

        CREATE TABLE topics (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL CHECK (category IN ('prophets', 'rulings', 'character', 'dua', 'faith')),
          review_status TEXT NOT NULL CHECK (review_status IN ('ai-draft', 'verified')),
          featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
          title_id TEXT NOT NULL,
          title_en TEXT NOT NULL,
          title_de TEXT NOT NULL,
          keywords_id TEXT NOT NULL,
          keywords_en TEXT NOT NULL,
          keywords_de TEXT NOT NULL,
          sort_order INTEGER NOT NULL
        );

        CREATE TABLE topic_ayahs (
          topic_id TEXT NOT NULL,
          surah_id INTEGER NOT NULL,
          ayah_number INTEGER NOT NULL,
          sort_order INTEGER NOT NULL,
          PRIMARY KEY (topic_id, surah_id, ayah_number),
          FOREIGN KEY (topic_id) REFERENCES topics(id),
          FOREIGN KEY (surah_id, ayah_number) REFERENCES ayahs(surah_id, ayah_number)
        );

        CREATE INDEX idx_topic_ayahs_topic ON topic_ayahs (topic_id, sort_order);
      `);
    }

    const insertSurah = db.prepare(`
      INSERT INTO surahs (
        id, name_ar, name_latin, name_id, name_en, name_de,
        revelation_type, ayah_count, has_standalone_bismillah, bismillah_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertAyah = db.prepare(`
      INSERT INTO ayahs (
        id, surah_id, ayah_number, text_uthmani, bismillah_prefix_len,
        trans_id, trans_en, trans_de, juz, page
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');

    db.exec('BEGIN');
    let globalId = 0;
    for (const surah of parsedText.surahs) {
      const meta = metadata.surahs.get(surah.id);
      const localized = SURAH_NAMES_LOCALIZED[surah.id];
      assert.ok(meta && localized, `Missing metadata for surah ${surah.id}`);
      assert.equal(
        surah.ayahs.length,
        meta.ayahCount,
        `Ayah count mismatch for surah ${surah.id}`,
      );

      insertSurah.run(
        surah.id,
        meta.nameAr || surah.nameAr,
        meta.nameLatin,
        localized.id,
        meta.nameEn,
        localized.de,
        meta.revelationType,
        meta.ayahCount,
        surah.hasStandaloneBismillah ? 1 : 0,
        surah.bismillahText,
      );

      for (const ayah of surah.ayahs) {
        globalId += 1;
        const key = `${surah.id}:${ayah.ayahNumber}`;
        const tId = transId.verses.get(key);
        const tEn = transEn.verses.get(key);
        const tDe = transDe.verses.get(key);
        assert.ok(tId && tEn && tDe, `Missing translation for ${key}`);

        const juz = resolveMarkerIndex(metadata.juzs, surah.id, ayah.ayahNumber);
        const page = resolveMarkerIndex(metadata.pages, surah.id, ayah.ayahNumber);

        insertAyah.run(
          globalId,
          surah.id,
          ayah.ayahNumber,
          ayah.textUthmani,
          ayah.bismillahPrefixLen,
          tId,
          tEn,
          tDe,
          juz,
          page,
        );
      }
    }

    assert.equal(globalId, 6236, `Expected 6236 inserted ayahs, got ${globalId}`);

    const translationVersions = JSON.stringify({
      id: transId.versionInfo,
      en: transEn.versionInfo,
      de: transDe.versionInfo,
    });

    const metaEntries: [string, string][] = [
      ['schema_version', String(schemaVersion)],
      ['db_version', `v${schemaVersion}`],
      ['tanzil_source_format', 'xml-v1.1'],
      ['tanzil_sha256', sha256.uthmaniXml],
      ['tanzil_metadata_sha256', sha256.metadataXml],
      ['trans_id_sha256', sha256.transId],
      ['trans_en_sha256', sha256.transEn],
      ['trans_de_sha256', sha256.transDe],
      ['translation_versions', translationVersions],
      ['fts_tokenizer', FTS_TOKENIZER],
      ['surah_count', '114'],
      ['ayah_count', '6236'],
      ['bismillah_count', String(parsedText.matchedBismillahCount)],
    ];
    if (topics && topicsJson) {
      const insertTopic = db.prepare(`
        INSERT INTO topics (
          id, category, review_status, featured, title_id, title_en, title_de,
          keywords_id, keywords_en, keywords_de, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertTopicAyah = db.prepare(`
        INSERT INTO topic_ayahs (topic_id, surah_id, ayah_number, sort_order)
        VALUES (?, ?, ?, ?)
      `);
      for (const [sortOrder, { id, category, reviewStatus, featured, title, keywords, ayahs }] of topics.entries()) {
        insertTopic.run(
          id, category, reviewStatus, Number(featured), title.id, title.en, title.de,
          JSON.stringify(keywords.id), JSON.stringify(keywords.en), JSON.stringify(keywords.de), sortOrder,
        );
        for (const [ayahOrder, [surahId, ayahNumber]] of ayahs.entries()) {
          insertTopicAyah.run(id, surahId, ayahNumber, ayahOrder);
        }
      }
      metaEntries.push(
        ['topics_version', '1'],
        ['topics_count', String(topics.length)],
        ['topics_sha256', sha256Hex(topicsJson)],
      );
    }

    for (const [k, v] of metaEntries) {
      insertMeta.run(k, v);
    }

    db.exec(`
      COMMIT;
      INSERT INTO ayahs_fts(ayahs_fts) VALUES ('rebuild');
      INSERT INTO ayahs_fts(ayahs_fts) VALUES ('optimize');
      ANALYZE;
      VACUUM;
    `);

    const journalRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    assert.equal(journalRow.journal_mode.toLowerCase(), 'delete');

    const integrityRow = db.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    assert.equal(integrityRow.integrity_check.toLowerCase(), 'ok');

    const surahCount = (db.prepare('SELECT COUNT(*) AS c FROM surahs').get() as { c: number }).c;
    const ayahCount = (db.prepare('SELECT COUNT(*) AS c FROM ayahs').get() as { c: number }).c;
    assert.equal(surahCount, 114);
    assert.equal(ayahCount, 6236);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

    if (topics) {
      const topicsCount = (db.prepare('SELECT COUNT(*) AS c FROM topics').get() as { c: number }).c;
      const topicAyahCount = (db.prepare('SELECT COUNT(*) AS c FROM topic_ayahs').get() as { c: number }).c;
      assert.ok(topicsCount >= MIN_TOPICS && topicsCount <= MAX_TOPICS, 'Invalid compiled topic count');
      assert.ok(topicAyahCount > 0, 'No compiled topic ayahs');
    }

    const sabarId = (
      db
        .prepare("SELECT COUNT(*) AS c FROM ayahs_fts WHERE ayahs_fts MATCH 'trans_id : \"sabar\"*'")
        .get() as { c: number }
    ).c;
    const patienceEn = (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM ayahs_fts WHERE ayahs_fts MATCH 'trans_en : \"patience\"*'",
        )
        .get() as { c: number }
    ).c;
    const geduldDe = (
      db
        .prepare(
          "SELECT COUNT(*) AS c FROM ayahs_fts WHERE ayahs_fts MATCH 'trans_de : \"Geduld\"*'",
        )
        .get() as { c: number }
    ).c;

    assert.ok(sabarId > 0, 'Expected FTS5 hits for sabar');
    assert.ok(patienceEn > 0, 'Expected FTS5 hits for patience');
    assert.ok(geduldDe > 0, 'Expected FTS5 hits for Geduld');

    db.close();

    const sizeBytes = fs.statSync(tempPath).size;
    assert.ok(
      sizeBytes <= MAX_QURAN_DB_BYTES,
      `Output DB size ${sizeBytes} exceeds ${MAX_QURAN_DB_BYTES} bytes (14 MB)`,
    );

    if (fs.existsSync(input.outPath)) {
      fs.unlinkSync(input.outPath);
    }
    fs.renameSync(tempPath, input.outPath);

    sha256.outputDb = sha256Hex(fs.readFileSync(input.outPath));
    return {
      outPath: input.outPath,
      sizeBytes,
      sha256,
      surahCount,
      ayahCount,
      matchedBismillahCount: parsedText.matchedBismillahCount,
      ftsTokenizer: FTS_TOKENIZER,
      sampleHits: { sabarId, patienceEn, geduldDe },
    };
  } catch (err) {
    try {
      db.close();
    } catch {
      // ignore close error on rollback
    }
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
    throw err;
  }
}

async function fetchOrLoadCached(
  url: string,
  cachePath: string,
  forceDownload: boolean,
): Promise<Buffer> {
  if (!forceDownload && fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, buffer);
  return buffer;
}

function getArg(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  return args[index + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const rootDir = process.cwd();
  const cacheDir = path.resolve(rootDir, getArg(args, '--cache-dir') ?? '.cache/tanzil');
  const schemaVersionRaw = getArg(args, '--schema-version');
  const schemaVersion = schemaVersionRaw ? Number(schemaVersionRaw) : 2;
  const forceDownload = args.includes('--force-download');
  const allowUnverifiedSources = args.includes('--allow-unverified-sources');

  assert.ok(
    Number.isInteger(schemaVersion) && schemaVersion >= 1,
    `Invalid --schema-version: ${schemaVersionRaw}`,
  );

  const outPath = path.resolve(
    rootDir,
    getArg(args, '--out') ?? `assets/db/quran_v${schemaVersion}.db`,
  );

  const [uthmaniXml, metadataXml, transId, transEn, transDe] = await Promise.all([
    fetchOrLoadCached(
      TANZIL_URLS.uthmaniXml,
      path.join(cacheDir, 'quran-uthmani.xml'),
      forceDownload,
    ),
    fetchOrLoadCached(
      TANZIL_URLS.metadataXml,
      path.join(cacheDir, 'quran-data.xml'),
      forceDownload,
    ),
    fetchOrLoadCached(
      TANZIL_URLS.transId,
      path.join(cacheDir, 'id.indonesian'),
      forceDownload,
    ),
    fetchOrLoadCached(
      TANZIL_URLS.transEn,
      path.join(cacheDir, 'en.sahih'),
      forceDownload,
    ),
    fetchOrLoadCached(
      TANZIL_URLS.transDe,
      path.join(cacheDir, 'de.bubenheim'),
      forceDownload,
    ),
  ]);

  const result = buildQuranDatabase({
    uthmaniXml,
    metadataXml,
    transId,
    transEn,
    transDe,
    outPath,
    schemaVersion,
    topicsJson: schemaVersion >= 2 ? fs.readFileSync(TOPICS_FILE) : undefined,
    expectedSha256: allowUnverifiedSources ? null : EXPECTED_TANZIL_SHA256,
  });

  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
