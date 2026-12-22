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
