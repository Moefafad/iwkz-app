import { tokenizeSearchQuery } from './ftsSanitizer';
import type { QuranTranslationLang } from './types';

export interface SynonymExpansionResult {
  originalTokens: string[];
  termGroups: string[][];
  expandedTerms: string[];
}

type LocalizedTerms = Readonly<Record<QuranTranslationLang, readonly string[]>>;

const INTOXICANT_TERMS: LocalizedTerms = {
  id: ['khamr', 'memabukkan', 'minuman keras'],
  en: ['intoxicant', 'wine'],
  de: ['berauschend', 'wein'],
};

const LOCALIZED_SYNONYMS: readonly LocalizedTerms[] = [
  { id: ['ibrahim'], en: ['abraham'], de: ['abraham'] },
  { id: ['musa'], en: ['moses'], de: ['moses'] },
  { id: ['isa'], en: ['jesus'], de: ['jesus'] },
  { id: ['maryam'], en: ['mary'], de: ['maria'] },
  { id: ['nuh'], en: ['noah'], de: ['noah'] },
  { id: ['yusuf'], en: ['joseph'], de: ['joseph'] },
  { id: ['sulaiman'], en: ['solomon'], de: ['solomon'] },
  { id: ['daud'], en: ['david'], de: ['david'] },
  { id: ['yunus'], en: ['jonah'], de: ['jonah'] },
  { id: ['riba', 'bunga bank'], en: ['usury'], de: ['zinsen', 'wucher'] },
  { id: ['orang tua', 'ibu', 'ayah'], en: ['parents'], de: ['eltern'] },
  { id: ['zakat', 'sedekah'], en: ['charity'], de: ['almosen'] },
  { id: ['puasa'], en: ['fasting'], de: ['fasten'] },
  { id: ['shalat', 'salat'], en: ['prayer'], de: ['gebet'] },
];

const SYNONYMS_BY_TOKEN = new Map<string, LocalizedTerms>([
  ['sabar', { id: ['bersabar', 'kesabaran'], en: [], de: [] }],
  ['syukur', { id: ['bersyukur'], en: [], de: [] }],
  ['ampun', { id: ['mengampuni', 'ampunan'], en: [], de: [] }],
  ['takwa', { id: ['bertakwa'], en: [], de: [] }],
]);

for (const token of ['alkohol', 'alcohol', 'miras', 'minuman keras', 'wein', 'berauschendes', 'khamr']) {
  SYNONYMS_BY_TOKEN.set(token, INTOXICANT_TERMS);
}

for (const terms of LOCALIZED_SYNONYMS) {
  for (const token of [...terms.id, ...terms.en, ...terms.de]) {
    SYNONYMS_BY_TOKEN.set(token, terms);
  }
}

export function expandSearchQuery(
  rawQuery: string,
  lang: QuranTranslationLang,
): SynonymExpansionResult {
  const words = tokenizeSearchQuery(rawQuery).map((token) => token.toLowerCase());
  const originalTokens: string[] = [];
  let consumedThrough = -1;
  for (const [index, word] of words.entries()) {
    if (index <= consumedThrough) {
      continue;
    }
    // All dictionary phrases are two words. Consume each phrase as one search group.
    const phrase = words.slice(index, index + 2).join(' ');
    if (index + 1 < words.length && SYNONYMS_BY_TOKEN.has(phrase)) {
      originalTokens.push(phrase);
      consumedThrough = index + 1;
    } else {
      originalTokens.push(word);
    }
  }

  const originalSet = new Set(originalTokens);
  const expandedTerms = new Set<string>();
  const termGroups = originalTokens.map((token) => {
    const alternatives = SYNONYMS_BY_TOKEN.get(token)?.[lang] ?? [];
    for (const alternative of alternatives) {
      if (!originalSet.has(alternative)) {
        expandedTerms.add(alternative);
      }
    }
    return [...new Set([token, ...alternatives])];
  });

  return { originalTokens, termGroups, expandedTerms: [...expandedTerms] };
}
