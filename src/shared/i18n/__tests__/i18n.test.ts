import * as Localization from 'expo-localization';

import de from '../de.json';
import en from '../en.json';
import id from '../id.json';
import { detectInitialLocale } from '../index';

function collectLeafEntries(
  obj: Record<string, unknown>,
  prefix = '',
): [string, string][] {
  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      entries.push([path, value]);
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      entries.push(
        ...collectLeafEntries(value as Record<string, unknown>, path),
      );
    }
  }
  return entries;
}

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe('i18n resources', () => {
  const idEntries = collectLeafEntries(id);
  const enEntries = collectLeafEntries(en);
  const deEntries = collectLeafEntries(de);

  const idKeys = idEntries.map(([key]) => key).sort();
  const enKeys = enEntries.map(([key]) => key).sort();
  const deKeys = deEntries.map(([key]) => key).sort();

  it('has identical nested key structure across id, en, and de', () => {
    expect(enKeys).toEqual(idKeys);
    expect(deKeys).toEqual(idKeys);
  });

  it('contains no empty strings in any locale', () => {
    for (const [locale, entries] of [
      ['id', idEntries],
      ['en', enEntries],
      ['de', deEntries],
    ] as const) {
      for (const [key, value] of entries) {
        expect({ locale, key, empty: value.trim().length === 0 }).toEqual({
          locale,
          key,
          empty: false,
        });
      }
    }
  });

  it('contains no corrupted characters in any locale', () => {
    const corrupted: { locale: string; key: string; value: string }[] = [];
    for (const [locale, entries] of [
      ['id', idEntries],
      ['en', enEntries],
      ['de', deEntries],
    ] as const) {
      for (const [key, value] of entries) {
        if (/\p{L}\?\p{L}/u.test(value) || value.includes('\uFFFD')) {
          corrupted.push({ locale, key, value });
        }
      }
    }
    expect(corrupted).toEqual([]);
  });

  it('contains no emoji codepoints in any locale', () => {
    for (const [locale, entries] of [
      ['id', idEntries],
      ['en', enEntries],
      ['de', deEntries],
    ] as const) {
      for (const [key, value] of entries) {
        expect({ locale, key, hasEmoji: EMOJI_REGEX.test(value) }).toEqual({
          locale,
          key,
          hasEmoji: false,
        });
      }
    }
  });
});

describe('detectInitialLocale', () => {
  const mockGetLocales = Localization.getLocales as jest.Mock;

  afterEach(() => {
    mockGetLocales.mockReset();
  });

  it.each([
    ['id-ID', 'id', 'ID', 'id'],
    ['en-US', 'en', 'US', 'en'],
    ['de-DE', 'de', 'DE', 'de'],
    ['fr-FR', 'fr', 'FR', 'id'],
  ] as const)(
    'maps %s to %s',
    (languageTag, languageCode, regionCode, expected) => {
      mockGetLocales.mockReturnValueOnce([
        { languageTag, languageCode, regionCode },
      ]);
      expect(detectInitialLocale()).toBe(expected);
    },
  );
});
