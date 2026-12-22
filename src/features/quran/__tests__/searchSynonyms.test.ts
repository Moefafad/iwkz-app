import { expandSearchQuery } from '../searchSynonyms';

describe('expandSearchQuery', () => {
  it('expands intoxicants only to terms for the selected translation', () => {
    expect(expandSearchQuery('alkohol', 'id')).toEqual({
      originalTokens: ['alkohol'],
      termGroups: [['alkohol', 'khamr', 'memabukkan', 'minuman keras']],
      expandedTerms: ['khamr', 'memabukkan', 'minuman keras'],
    });
    expect(expandSearchQuery('alkohol', 'de').expandedTerms).toEqual(['berauschend', 'wein']);
    expect(expandSearchQuery('alkohol', 'en').expandedTerms).toEqual(['intoxicant', 'wine']);
  });

  it('expands prophet names and Indonesian affixes', () => {
    expect(expandSearchQuery('ibrahim', 'de').expandedTerms).toEqual(['abraham']);
    expect(expandSearchQuery('sabar', 'id').expandedTerms).toEqual(['bersabar', 'kesabaran']);
    expect(expandSearchQuery('sabar', 'en').expandedTerms).toEqual([]);
  });

  it('keeps recognized phrases together and reports each added term once', () => {
    expect(expandSearchQuery('Minuman keras alkohol KHAMR', 'id')).toEqual({
      originalTokens: ['minuman keras', 'alkohol', 'khamr'],
      termGroups: [
        ['minuman keras', 'khamr', 'memabukkan'],
        ['alkohol', 'khamr', 'memabukkan', 'minuman keras'],
        ['khamr', 'memabukkan', 'minuman keras'],
      ],
      expandedTerms: ['memabukkan'],
    });
  });

  it('preserves unrelated terms', () => {
    expect(expandSearchQuery('sepeda', 'id')).toEqual({
      originalTokens: ['sepeda'],
      termGroups: [['sepeda']],
      expandedTerms: [],
    });
  });
});
