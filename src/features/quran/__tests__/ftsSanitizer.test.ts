import {
  buildSafeFtsQuery,
  buildSafeFtsQueryFromGroups,
  resolveSearchLanguage,
  tokenizeSearchQuery,
  translationToColumn,
} from '../ftsSanitizer';

describe('ftsSanitizer', () => {
  it('resolves active search language and maps strictly to translation column', () => {
    expect(resolveSearchLanguage('id', 'de')).toBe('id');
    expect(resolveSearchLanguage('en', 'id')).toBe('en');
    expect(resolveSearchLanguage('de', 'id')).toBe('de');
    expect(resolveSearchLanguage('none', 'de')).toBe('de');
    expect(resolveSearchLanguage('none', 'en')).toBe('en');

    expect(translationToColumn('id')).toBe('trans_id');
    expect(translationToColumn('en')).toBe('trans_en');
    expect(translationToColumn('de')).toBe('trans_de');
  });

  it('builds safe column-scoped prefix queries for normal and multi-word terms', () => {
    expect(buildSafeFtsQuery('sabar', 'id')).toBe('trans_id : "sabar"*');
    expect(buildSafeFtsQuery('patience prayer', 'en')).toBe(
      'trans_en : "patience"* AND trans_en : "prayer"*',
    );
    expect(buildSafeFtsQuery('Geduld Güte', 'de')).toBe(
      'trans_de : "Geduld"* AND trans_de : "Güte"*',
    );
    expect(buildSafeFtsQuery('Gu\u0308te', 'de')).toBe('trans_de : "Güte"*');
  });

  it('neutralizes special FTS5 characters and reserved operators', () => {
    expect(buildSafeFtsQuery('sabar (test', 'id')).toBe(
      'trans_id : "sabar"* AND trans_id : "test"*',
    );
    expect(buildSafeFtsQuery('OR -', 'id')).toBe('trans_id : "OR"*');
    expect(buildSafeFtsQuery('NOT AND NEAR "patience"* (foo):bar', 'en')).toBe(
      'trans_en : "NOT"* AND trans_en : "AND"* AND trans_en : "NEAR"* AND trans_en : "patience"* AND trans_en : "foo"* AND trans_en : "bar"*',
    );
  });

  it('groups alternatives and keeps phrase and AND precedence', () => {
    const alternatives = [['khamr', 'minuman keras', 'memabukkan']];
    const grouped = '(trans_id : "khamr"* OR trans_id : "minuman keras" OR trans_id : "memabukkan"*)';
    expect(buildSafeFtsQueryFromGroups(alternatives, 'id')).toBe(grouped);
    expect(buildSafeFtsQueryFromGroups([...alternatives, ['larangan']], 'id')).toBe(
      grouped + ' AND trans_id : "larangan"*',
    );
  });

  it('quotes operator words and strips punctuation inside alternatives', () => {
    expect(buildSafeFtsQueryFromGroups([['("OR")', 'NOT (NEAR) AND*'], ['---']], 'de')).toBe(
      '(trans_de : "OR"* OR trans_de : "NOT NEAR AND")',
    );
    expect(buildSafeFtsQueryFromGroups([[], ['* ()']], 'de')).toBeNull();
  });

  it('returns null for empty or punctuation-only inputs and caps token count', () => {
    expect(buildSafeFtsQuery('', 'id')).toBeNull();
    expect(buildSafeFtsQuery('--- (( )) *** :::', 'de')).toBeNull();
    expect(tokenizeSearchQuery('a b c d e f g h i j')).toHaveLength(8);
  });
});
