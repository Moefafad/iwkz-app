/**
 * Exact official Tanzil Uthmani v1.1 Bismillah variants verified from quran-uthmani.xml.
 * - Standard variant: 110 surahs (and Surah 1:1 / Surah 27:30)
 * - Shaddah variant: Surah 95 (At-Tin) and Surah 97 (Al-Qadr)
 */
export const TANZIL_BISMILLAH_STANDARD =
  '\u0628\u0650\u0633\u0652\u0645\u0650 \u0671\u0644\u0644\u0651\u064e\u0647\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0652\u0645\u064e\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0650\u064a\u0645\u0650';

export const TANZIL_BISMILLAH_SHADDAH =
  '\u0628\u0651\u0650\u0633\u0652\u0645\u0650 \u0671\u0644\u0644\u0651\u064e\u0647\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0652\u0645\u064e\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0650\u064a\u0645\u0650';

export const OFFICIAL_TANZIL_BISMILLAH_VARIANTS = [
  TANZIL_BISMILLAH_STANDARD,
  TANZIL_BISMILLAH_SHADDAH,
] as const;

export function isOfficialTanzilBismillah(value: string): boolean {
  return (OFFICIAL_TANZIL_BISMILLAH_VARIANTS as readonly string[]).includes(value);
}

/**
 * Returns the length of a leading Bismillah prefix (including trailing whitespace)
 * when parsing plain `.txt` Tanzil files. Returns 0 for Surah 1 (Bismillah is Ayah 1),
 * Surah 9 (no Bismillah), and any ayah > 1 (preserving mid-ayah Bismillah in Surah 27:30).
 */
export function detectBismillahPrefixLength(
  surahId: number,
  ayahNumber: number,
  rawText: string,
): number {
  if (ayahNumber !== 1 || surahId === 1 || surahId === 9) {
    return 0;
  }

  for (const variant of OFFICIAL_TANZIL_BISMILLAH_VARIANTS) {
    if (!rawText.startsWith(variant)) {
      continue;
    }
    const after = rawText.slice(variant.length);
    const whitespaceMatch = /^\s+/.exec(after);
    if (whitespaceMatch) {
      return variant.length + whitespaceMatch[0].length;
    }
  }

  return 0;
}

export function getAyahDisplayText(
  textUthmani: string,
  bismillahPrefixLen: number,
): string {
  if (bismillahPrefixLen > 0) {
    return textUthmani.slice(bismillahPrefixLen).trimStart();
  }
  return textUthmani;
}
