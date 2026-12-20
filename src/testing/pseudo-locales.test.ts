import { EN_MESSAGES, placeholdersOf } from '@facebreak/core';

import * as stub from '../testing-stub/pseudo-locales';
import { isPseudoLocaleTag, PSEUDO_LOCALE_KIND, PSEUDO_LOCALE_TAGS, pseudoLocaleDefinition } from './pseudo-locales';

describe('src/testing/pseudo-locales.ts (008 research §10, FR-032)', () => {
  it('defines en-XA (accented, ltr, en numbers) and ar-XB (bidi, rtl, ar numbers)', () => {
    expect(PSEUDO_LOCALE_KIND).toBe('FACEBREAK_PSEUDO_LOCALE');
    expect(PSEUDO_LOCALE_TAGS).toEqual(['en-XA', 'ar-XB']);
    expect(pseudoLocaleDefinition('en-XA')).toMatchObject({ tag: 'en-XA', direction: 'ltr', formatLocale: 'en', mode: 'accented' });
    expect(pseudoLocaleDefinition('ar-XB')).toMatchObject({ tag: 'ar-XB', direction: 'rtl', formatLocale: 'ar', mode: 'bidi' });
    expect(pseudoLocaleDefinition('en')).toBeUndefined();
    expect(isPseudoLocaleTag('en-XA')).toBe(true);
    expect(isPseudoLocaleTag('ar')).toBe(false);
  });

  it('builds every table entry from English, bracketed, with the same placeholders', () => {
    for (const tag of PSEUDO_LOCALE_TAGS) {
      const table = pseudoLocaleDefinition(tag)?.table ?? {};
      for (const [key, english] of Object.entries(EN_MESSAGES)) {
        const value = table[key as keyof typeof EN_MESSAGES] ?? '';
        expect(value.startsWith('[')).toBe(true);
        expect(value.endsWith(']')).toBe(true);
        expect([...placeholdersOf(value)]).toEqual([...placeholdersOf(english)]);
      }
    }
  });
});

describe('src/testing-stub/pseudo-locales.ts', () => {
  it('knows no pseudo-locale and carries no marker', () => {
    expect(stub.PSEUDO_LOCALE_TAGS).toEqual([]);
    expect(stub.isPseudoLocaleTag('en-XA')).toBe(false);
    expect(stub.pseudoLocaleDefinition('en-XA')).toBeUndefined();
    expect(stub.PSEUDO_LOCALE_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
