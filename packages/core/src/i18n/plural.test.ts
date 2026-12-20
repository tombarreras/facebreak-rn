// 008 FR-014: CLDR plural categories for integers (tasks T006). Vectors: CLDR's own @integer samples.
import { describe, expect, it } from '@jest/globals';

import { PLURAL_RULES } from './cldr-data.ts';
import { integerSamples, PLURAL_CATEGORIES, pluralCategory, requiredCategories, ruleHolds } from './plural.ts';

describe('pluralCategory over every CLDR @integer sample', () => {
  const languages = Object.keys(PLURAL_RULES);

  it('covers every shipped language', () => {
    for (const language of ['ar', 'en', 'ja', 'pl', 'ru', 'mt', 'lt', 'lv', 'he', 'fr', 'pcm', 'fil', 'zh', 'nb', 'id']) expect(languages).toContain(language);
  });

  it.each(languages)('%s: every sample falls in its own category', (language) => {
    let checked = 0;
    for (const category of PLURAL_CATEGORIES) {
      for (const n of integerSamples(language, category)) {
        expect([language, n, pluralCategory(language, n)]).toEqual([language, n, category]);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('requiredCategories', () => {
  it('lists the integer categories, other always', () => {
    expect(requiredCategories('ar')).toEqual(['zero', 'one', 'two', 'few', 'many', 'other']);
    expect(requiredCategories('en')).toEqual(['one', 'other']);
    expect(requiredCategories('ja')).toEqual(['other']);
    expect(requiredCategories('pl')).toEqual(['one', 'few', 'many', 'other']);
    expect(requiredCategories('ru')).toEqual(['one', 'few', 'many', 'other']);
  });

  it('falls back to the language of a regional tag and to other for an unknown language', () => {
    expect(requiredCategories('ar-EG')).toEqual(requiredCategories('ar'));
    expect(requiredCategories('xx')).toEqual(['other']);
    expect(pluralCategory('xx', 1)).toBe('other');
  });
});

describe('ruleHolds', () => {
  it('reads ranges, modulo and or/and', () => {
    expect(ruleHolds('n % 10 = 2..4 and n % 100 != 12..14 @integer 2', 22)).toBe(true);
    expect(ruleHolds('n % 10 = 2..4 and n % 100 != 12..14 @integer 2', 12)).toBe(false);
    expect(ruleHolds('n = 0 or n = 1', 1)).toBe(true);
    expect(ruleHolds('i = 1 and v = 0', 1)).toBe(true);
    expect(ruleHolds('@integer 0', 7)).toBe(true);
  });

  it('uses the absolute value', () => {
    expect(pluralCategory('en', -1)).toBe('one');
    expect(pluralCategory('en', 2)).toBe('other');
  });
});
