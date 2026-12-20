// 008 FR-032, research §10: pseudo-localisation (tasks T099).
import { describe, expect, it } from '@jest/globals';

import { EN_MESSAGES } from './en.ts';
import { placeholdersOf } from './message-format.ts';
import { POP_DIRECTIONAL_FORMATTING, pseudoLocalize, pseudoLocalizeTable, RIGHT_TO_LEFT_OVERRIDE } from './pseudo.ts';

describe('pseudoLocalize', () => {
  it('accents letters and wraps the text in brackets', () => {
    const out = pseudoLocalize('Settings', 'accented');
    expect(out.startsWith('[Šéţţîñĝš')).toBe(true);
    expect(out.endsWith(']')).toBe(true);
  });

  it('expands by at least 40 % and at least 4 characters', () => {
    for (const text of ['OK', 'Settings', 'Apparent age: {age}', EN_MESSAGES['privacy.onDevice.body']]) {
      const out = pseudoLocalize(text, 'accented');
      expect(out.length).toBeGreaterThanOrEqual(Math.ceil(text.length * 1.4));
      expect(out.length).toBeGreaterThanOrEqual(text.length + 4);
    }
  });

  it('keeps placeholders, plural syntax and #', () => {
    const plural = '{n, plural, one {# second} other {# seconds}}';
    const out = pseudoLocalize(plural, 'accented');
    expect(out).toContain('{n, plural, one {# šéçöñð} other {# šéçöñðš}}');
    expect(pseudoLocalize('Apparent age: {age} years ({min} to {max})', 'accented')).toContain('{age}');
  });

  it('wraps bidi text in a right-to-left override inside the brackets', () => {
    const out = pseudoLocalize('Back', 'bidi');
    expect(out.startsWith(`[${RIGHT_TO_LEFT_OVERRIDE}`)).toBe(true);
    expect(out.endsWith(`${POP_DIRECTIONAL_FORMATTING}]`)).toBe(true);
  });

  it('gives every English value the same placeholders (C16)', () => {
    const table = pseudoLocalizeTable(EN_MESSAGES, 'accented');
    for (const [key, value] of Object.entries(EN_MESSAGES)) {
      expect([key, [...placeholdersOf(table[key as keyof typeof table]).entries()]]).toEqual([key, [...placeholdersOf(value).entries()]]);
    }
  });
});
