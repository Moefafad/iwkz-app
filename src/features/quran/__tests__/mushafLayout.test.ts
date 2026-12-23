import { TANZIL_BISMILLAH_SHADDAH, TANZIL_BISMILLAH_STANDARD } from '../bismillah';
import {
  MUSHAF_MAX_PAGE,
  MUSHAF_MIN_PAGE,
  clampMushafPage,
  groupPageAyahsBySurah,
  resolveRtlSwipePage,
  toArabicIndicDigits,
} from '../mushafLayout';
import type { Ayah, Surah } from '../types';

function surah(id: number, bismillahText: string | null): Surah {
  return {
    id,
    nameAr: `ar-${id}`,
    nameLatin: `latin-${id}`,
    nameId: `id-${id}`,
    nameEn: `en-${id}`,
    nameDe: `de-${id}`,
    revelationType: 'Meccan',
    ayahCount: 10,
    hasStandaloneBismillah: bismillahText !== null,
    bismillahText,
  };
}

function ayah(surahId: number, ayahNumber: number): Ayah {
  return {
    id: surahId * 1000 + ayahNumber,
    surahId,
    ayahNumber,
    textUthmani: `text-${surahId}-${ayahNumber}`,
    bismillahPrefixLen: 0,
    transId: '',
    transEn: '',
    transDe: '',
    juz: 1,
    page: 1,
  };
}

const SURAHS = new Map(
  [
    surah(1, null),
    surah(2, TANZIL_BISMILLAH_STANDARD),
    surah(9, null),
    surah(95, TANZIL_BISMILLAH_SHADDAH),
    surah(112, TANZIL_BISMILLAH_STANDARD),
    surah(113, TANZIL_BISMILLAH_STANDARD),
    surah(114, TANZIL_BISMILLAH_STANDARD),
  ].map((item) => [item.id, item]),
);

const range = (surahId: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => ayah(surahId, from + index));

const summarize = (ayahs: Ayah[]) =>
  groupPageAyahsBySurah(ayahs, SURAHS).map((segment) => ({
    surahId: segment.surah.id,
    showSurahHeader: segment.showSurahHeader,
    bismillahText: segment.bismillahText,
    ayahs: segment.ayahs.map((item) => item.ayahNumber),
  }));

describe('toArabicIndicDigits', () => {
  it('maps every western digit to its Arabic-Indic form', () => {
    expect(toArabicIndicDigits(1)).toBe('١');
    expect(toArabicIndicDigits(255)).toBe('٢٥٥');
    expect(toArabicIndicDigits(9876543210)).toBe('٩٨٧٦٥٤٣٢١٠');
  });
});

describe('clampMushafPage', () => {
  it('keeps pages inside 1..604', () => {
    expect([MUSHAF_MIN_PAGE, MUSHAF_MAX_PAGE]).toEqual([1, 604]);
    expect(clampMushafPage(0)).toBe(1);
    expect(clampMushafPage(605)).toBe(604);
    expect(clampMushafPage(42)).toBe(42);
    expect(clampMushafPage(Number.NaN)).toBe(1);
  });
});

describe('groupPageAyahsBySurah', () => {
  it.each([
    ['page 1, Al-Fatihah keeps its Bismillah as ayah 1', range(1, 1, 7), 1, true, null],
    ['page 2, start of Al-Baqarah', range(2, 1, 5), 2, true, TANZIL_BISMILLAH_STANDARD],
    ['page 187, At-Tawbah has no Bismillah', range(9, 1, 1), 9, true, null],
    ['page 597, shaddah Bismillah', range(95, 1, 1), 95, true, TANZIL_BISMILLAH_SHADDAH],
    ['a continuation page', range(2, 6, 10), 2, false, null],
  ])('%s', (_label, ayahs, surahId, showSurahHeader, bismillahText) => {
    expect(summarize(ayahs)).toEqual([
      { surahId, showSurahHeader, bismillahText, ayahs: ayahs.map((item) => item.ayahNumber) },
    ]);
  });

  it('splits page 604 into three headed surahs with one Bismillah each', () => {
    const segments = summarize([...range(112, 1, 4), ...range(113, 1, 5), ...range(114, 1, 6)]);

    expect(segments.map((segment) => segment.surahId)).toEqual([112, 113, 114]);
    for (const segment of segments) {
      expect(segment.showSurahHeader).toBe(true);
      expect(segment.bismillahText).toBe(TANZIL_BISMILLAH_STANDARD);
    }
  });

  it('gives a surah that starts mid-page its header after the previous surah tail', () => {
    expect(summarize([ayah(1, 7), ayah(2, 1)])).toEqual([
      { surahId: 1, showSurahHeader: false, bismillahText: null, ayahs: [7] },
      { surahId: 2, showSurahHeader: true, bismillahText: TANZIL_BISMILLAH_STANDARD, ayahs: [1] },
    ]);
  });
});

describe('resolveRtlSwipePage', () => {
  it.each([
    [2, 80, 0, 3],
    [2, -80, 0, 1],
    [604, 80, 0, 604],
    [1, -80, 0, 1],
    [10, 10, 0, 10],
    [10, 50, 400, 10],
    [10, -50, -400, 10],
    [10, 0, 401, 11],
    [10, 0, -401, 9],
  ])('page %i with translationX %i and velocityX %i lands on %i', (page, dx, vx, expected) => {
    expect(resolveRtlSwipePage(page, dx, vx)).toBe(expected);
  });
});
