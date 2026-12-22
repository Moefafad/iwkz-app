import type { AppLocale, QuranTranslation } from '@/features/settings/types';

import type { ActiveTranslationColumn, QuranTranslationLang } from './types';

export function resolveSearchLanguage(
  translation: QuranTranslation,
  appLocale: AppLocale,
): QuranTranslationLang {
  if (translation === 'id' || translation === 'en' || translation === 'de') {
    return translation;
  }
  return appLocale;
}

export function translationToColumn(
  lang: QuranTranslationLang,
): ActiveTranslationColumn {
  switch (lang) {
    case 'id':
      return 'trans_id';
    case 'en':
      return 'trans_en';
    case 'de':
      return 'trans_de';
  }
}

export function tokenizeSearchQuery(rawQuery: string, maxTokens = 8): string[] {
  const normalized = rawQuery.normalize('NFC');
  const matches = normalized.match(/[\p{L}\p{N}]+/gu);
  if (!matches || matches.length === 0) {
    return [];
  }
  return matches.slice(0, maxTokens);
}

/**
 * Builds a strictly column-scoped, injection-safe SQLite FTS5 MATCH expression.
 * Double-quoting every alphanumeric token ensures reserved operators (AND/OR/NOT/NEAR)
 * and special characters (", (, ), *, -, :, etc.) never trigger FTS5 syntax errors.
 */
export function buildSafeFtsQuery(
  rawQuery: string,
  lang: QuranTranslationLang,
): string | null {
  const tokens = tokenizeSearchQuery(rawQuery);
  if (tokens.length === 0) {
    return null;
  }
  const column = translationToColumn(lang);
  return tokens
    .map((token) => `${column} : "${token.replace(/"/g, '""')}"*`)
    .join(' AND ');
}

export function buildSafeFtsQueryFromGroups(
  termGroups: readonly (readonly string[])[],
  lang: QuranTranslationLang,
): string | null {
  const column = translationToColumn(lang);
  const groups: string[] = [];

  for (const group of termGroups) {
    const alternatives: string[] = [];
    for (const term of group) {
      const tokens = tokenizeSearchQuery(term, Infinity);
      if (tokens.length > 0) {
        const phrase = tokens.join(' ').replace(/"/g, '""');
        alternatives.push(`${column} : "${phrase}"${tokens.length === 1 ? '*' : ''}`);
      }
    }
    if (alternatives.length > 0) {
      const joined = alternatives.join(' OR ');
      groups.push(alternatives.length === 1 ? joined : `(${joined})`);
    }
  }

  return groups.length > 0 ? groups.join(' AND ') : null;
}
