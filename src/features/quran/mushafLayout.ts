import type { Ayah, Surah } from './types';

export const MUSHAF_MIN_PAGE = 1;
export const MUSHAF_MAX_PAGE = 604;

const ARABIC_INDIC_ZERO = 0x0660;
const SWIPE_DISTANCE = 50;
const SWIPE_VELOCITY = 400;

export interface MushafSurahSegment {
  surah: Surah;
  showSurahHeader: boolean;
  bismillahText: string | null;
  ayahs: Ayah[];
}

export function toArabicIndicDigits(value: number): string {
  return String(value).replace(/\d/g, (digit) =>
    String.fromCharCode(ARABIC_INDIC_ZERO + Number(digit)),
  );
}

export function clampMushafPage(page: number): number {
  if (!Number.isFinite(page)) return MUSHAF_MIN_PAGE;
  return Math.min(MUSHAF_MAX_PAGE, Math.max(MUSHAF_MIN_PAGE, Math.trunc(page)));
}

/**
 * Splits one page of ayahs (already in mushaf order) into per-surah runs.
 * Ayahs of a surah missing from `surahById` are left out, so callers must
 * check the metadata is complete before rendering Quran text.
 */
export function groupPageAyahsBySurah(
  ayahs: readonly Ayah[],
  surahById: ReadonlyMap<number, Surah>,
): MushafSurahSegment[] {
  const segments: MushafSurahSegment[] = [];

  for (const ayah of ayahs) {
    let segment = segments.at(-1);
    if (segment?.surah.id !== ayah.surahId) {
      const surah = surahById.get(ayah.surahId);
      if (!surah) continue;
      segment = { surah, showSurahHeader: false, bismillahText: null, ayahs: [] };
      segments.push(segment);
    }
    segment.ayahs.push(ayah);
    if (ayah.ayahNumber === 1) {
      const { hasStandaloneBismillah, bismillahText } = segment.surah;
      segment.showSurahHeader = true;
      segment.bismillahText = hasStandaloneBismillah && bismillahText ? bismillahText : null;
    }
  }

  return segments;
}

/** Arabic book direction: dragging right turns forward, dragging left turns back. */
export function resolveRtlSwipePage(
  currentPage: number,
  translationX: number,
  velocityX: number,
): number {
  if (translationX > SWIPE_DISTANCE || velocityX > SWIPE_VELOCITY) {
    return clampMushafPage(currentPage + 1);
  }
  if (translationX < -SWIPE_DISTANCE || velocityX < -SWIPE_VELOCITY) {
    return clampMushafPage(currentPage - 1);
  }
  return clampMushafPage(currentPage);
}
