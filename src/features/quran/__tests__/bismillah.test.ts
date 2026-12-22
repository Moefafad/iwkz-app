import {
  TANZIL_BISMILLAH_SHADDAH,
  TANZIL_BISMILLAH_STANDARD,
  detectBismillahPrefixLength,
  getAyahDisplayText,
  isOfficialTanzilBismillah,
} from '../bismillah';
import {
  EXPECTED_TANZIL_SHA256,
  parseQuranUthmaniTxt,
  parseQuranUthmaniXml,
  verifySourceHashes,
} from '../../../../scripts/build-quran-db';

describe('bismillah helpers', () => {
  it('recognizes exactly the two official Tanzil v1.1 Uthmani Bismillah variants', () => {
    expect(isOfficialTanzilBismillah(TANZIL_BISMILLAH_STANDARD)).toBe(true);
    expect(isOfficialTanzilBismillah(TANZIL_BISMILLAH_SHADDAH)).toBe(true);
    expect(isOfficialTanzilBismillah('بسم الله الرحمن الرحيم')).toBe(false);
    expect(isOfficialTanzilBismillah('')).toBe(false);
  });

  it('never strips Bismillah from Surah 1, Surah 9, or mid-ayah Surah 27:30', () => {
    expect(detectBismillahPrefixLength(1, 1, TANZIL_BISMILLAH_STANDARD)).toBe(0);
    expect(
      detectBismillahPrefixLength(
        9,
        1,
        '\u0628\u064e\u0631\u064e\u0627\u0653\u0621\u064e\u0629\u064c \u0645\u0651\u0650\u0646\u064e \u0671\u0644\u0644\u0651\u064e\u0647\u0650',
      ),
    ).toBe(0);
    expect(
      detectBismillahPrefixLength(
        27,
        30,
        `\u0625\u0650\u0646\u0651\u064e\u0647\u064f\u06e5 \u0645\u0650\u0646 \u0633\u064f\u0644\u064e\u064a\u0652\u0645\u064e\u0670\u0646\u064e \u0648\u064e\u0625\u0650\u0646\u0651\u064e\u0647\u064f\u06e5 ${TANZIL_BISMILLAH_STANDARD}`,
      ),
    ).toBe(0);
  });

  it('detects standard and shaddah Bismillah prefixes on Ayah 1 for .txt fallback', () => {
    const surah2Txt = `${TANZIL_BISMILLAH_STANDARD} \u0627\u0644\u0653\u0645\u0653`;
    const prefix2 = detectBismillahPrefixLength(2, 1, surah2Txt);
    expect(prefix2).toBe(TANZIL_BISMILLAH_STANDARD.length + 1);
    expect(getAyahDisplayText(surah2Txt, prefix2)).toBe('\u0627\u0644\u0653\u0645\u0653');

    const surah95Txt = `${TANZIL_BISMILLAH_SHADDAH} \u0648\u064e\u0671\u0644\u062a\u0651\u0650\u064a\u0646\u0650`;
    const prefix95 = detectBismillahPrefixLength(95, 1, surah95Txt);
    expect(prefix95).toBe(TANZIL_BISMILLAH_SHADDAH.length + 1);
    expect(getAyahDisplayText(surah95Txt, prefix95)).toBe('\u0648\u064e\u0671\u0644\u062a\u0651\u0650\u064a\u0646\u0650');

    const surah97Txt = `${TANZIL_BISMILLAH_SHADDAH} \u0625\u0650\u0646\u0651\u064e\u0627\u0653`;
    const prefix97 = detectBismillahPrefixLength(97, 1, surah97Txt);
    expect(prefix97).toBe(TANZIL_BISMILLAH_SHADDAH.length + 1);
    expect(getAyahDisplayText(surah97Txt, prefix97)).toBe('\u0625\u0650\u0646\u0651\u064e\u0627\u0653');
  });

  it('asserts matchedBismillahCount === 112 in defensive .txt parser', () => {
    const lines: string[] = [];
    // Surah 1: 7 ayahs (no prefix stripped)
    lines.push(`1|1|${TANZIL_BISMILLAH_STANDARD}`);
    for (let a = 2; a <= 7; a += 1) lines.push(`1|${a}|text`);
    // Remaining 113 surahs totaling 6229 ayahs to reach 6236 exactly
    let remaining = 6236 - 7;
    for (let s = 2; s <= 114; s += 1) {
      const count = s === 114 ? remaining : 1;
      remaining -= count;
      const variant =
        s === 95 || s === 97 ? TANZIL_BISMILLAH_SHADDAH : TANZIL_BISMILLAH_STANDARD;
      const firstText = s === 9 ? 'baraah' : `${variant} body`;
      lines.push(`${s}|1|${firstText}`);
      for (let a = 2; a <= count; a += 1) {
        lines.push(`${s}|${a}|body`);
      }
    }
    const result = parseQuranUthmaniTxt(lines.join('\n'));
    expect(result.ayahs).toHaveLength(6236);
    expect(result.matchedBismillahCount).toBe(112);

    const s95a1 = result.ayahs.find((a) => a.surahId === 95 && a.ayahNumber === 1);
    const s97a1 = result.ayahs.find((a) => a.surahId === 97 && a.ayahNumber === 1);
    expect(s95a1?.bismillahPrefixLen).toBe(TANZIL_BISMILLAH_SHADDAH.length + 1);
    expect(s97a1?.bismillahPrefixLen).toBe(TANZIL_BISMILLAH_SHADDAH.length + 1);
  });

  it('rejects wrong Bismillah variant on Surah 95/97 in TXT parser and preserves trailing whitespace', () => {
    const buildTxt = (variantFor95: string, trailing = '') => {
      const lines: string[] = [`1|1|${TANZIL_BISMILLAH_STANDARD}`];
      for (let a = 2; a <= 7; a += 1) lines.push(`1|${a}|text`);
      let remaining = 6236 - 7;
      for (let s = 2; s <= 114; s += 1) {
        const count = s === 114 ? remaining : 1;
        remaining -= count;
        const variant =
          s === 95
            ? variantFor95
            : s === 97
              ? TANZIL_BISMILLAH_SHADDAH
              : TANZIL_BISMILLAH_STANDARD;
        const firstText = s === 9 ? `baraah${trailing}` : `${variant} body${trailing}`;
        lines.push(`${s}|1|${firstText}`);
        for (let a = 2; a <= count; a += 1) {
          lines.push(`${s}|${a}|body`);
        }
      }
      return lines.join('\n');
    };

    expect(() => parseQuranUthmaniTxt(buildTxt(TANZIL_BISMILLAH_STANDARD))).toThrow(
      /Unexpected Bismillah prefix variant on 95:1/,
    );

    const withTrailing = parseQuranUthmaniTxt(buildTxt(TANZIL_BISMILLAH_SHADDAH, '  '));
    const s9a1 = withTrailing.ayahs.find((a) => a.surahId === 9 && a.ayahNumber === 1);
    expect(s9a1?.textUthmani).toBe('baraah  ');
  });

  it('rejects duplicate Bismillah in XML ayah text and tampered SHA-256 hashes', () => {
    const buildXml = (surah4Body: string) => {
      const parts: string[] = ['<quran>'];
      parts.push(`<sura index="1" name="s1"><aya index="1" text="${TANZIL_BISMILLAH_STANDARD}" />`);
      for (let a = 2; a <= 7; a += 1) parts.push(`<aya index="${a}" text="x" />`);
      parts.push('</sura>');
      let remaining = 6236 - 7;
      for (let s = 2; s <= 114; s += 1) {
        const count = s === 114 ? remaining : 1;
        remaining -= count;
        parts.push(`<sura index="${s}" name="s${s}">`);
        if (s === 4) {
          parts.push(surah4Body);
        } else if (s === 9) {
          parts.push('<aya index="1" text="\u0628\u064e\u0631\u064e\u0627\u0653\u0621\u064e\u0629\u064c" />');
        } else {
          const variant =
            s === 95 || s === 97 ? TANZIL_BISMILLAH_SHADDAH : TANZIL_BISMILLAH_STANDARD;
          parts.push(`<aya index="1" text="body" bismillah="${variant}" />`);
        }
        for (let a = 2; a <= count; a += 1) parts.push(`<aya index="${a}" text="x" />`);
        parts.push('</sura>');
      }
      parts.push('</quran>');
      return parts.join('\n');
    };

    expect(() =>
      parseQuranUthmaniXml(
        buildXml(
          `<aya index="1" text="${TANZIL_BISMILLAH_STANDARD} body" bismillah="${TANZIL_BISMILLAH_STANDARD}" />`,
        ),
      ),
    ).toThrow(/Duplicate leading Bismillah found in ayah text on 4:1/);

    expect(() =>
      verifySourceHashes(
        {
          ...EXPECTED_TANZIL_SHA256,
          transId: '0'.repeat(64),
        },
        EXPECTED_TANZIL_SHA256,
      ),
    ).toThrow(/SHA-256 mismatch for transId/);
  });
});
