// 008 FR-014, FR-015, FR-018: the ICU-subset message formatter (tasks T009).
import { describe, expect, it } from '@jest/globals';

import { formatMessage, MessageParamError, MessageSyntaxError, parseMessage, placeholdersOf, pluralSelectorsOf } from './message-format.ts';

describe('formatMessage', () => {
  it('substitutes named placeholders', () => {
    expect(formatMessage('Apparent age: {age} years ({min} to {max})', { age: 31, min: 25, max: 38 }, 'en', 'ltr')).toBe('Apparent age: 31 years (25 to 38)');
    expect(formatMessage('{name}, premium', { name: 'Ancestry' }, 'en', 'ltr')).toBe('Ancestry, premium');
  });

  it('formats numbers in the locale digits', () => {
    expect(formatMessage('{n}', { n: 45 }, 'ar-EG', 'rtl')).toBe('٤٥');
    expect(formatMessage('{n, number}', { n: 2.5 }, 'de', 'ltr')).toBe('2,5');
  });

  it('selects exact plural cases, then CLDR categories, then other; # is the formatted number', () => {
    const message = '{n, plural, =0 {none} one {# second} other {# seconds}}';
    expect(formatMessage(message, { n: 0 }, 'en', 'ltr')).toBe('none');
    expect(formatMessage(message, { n: 1 }, 'en', 'ltr')).toBe('1 second');
    expect(formatMessage(message, { n: 2 }, 'en', 'ltr')).toBe('2 seconds');
    expect(formatMessage(message, { n: 1234 }, 'en', 'ltr')).toBe('1,234 seconds');
    const arabic = '{n, plural, zero {z#} one {o#} two {t#} few {f#} many {m#} other {x#}}';
    expect([0, 1, 2, 3, 11, 100].map((n) => formatMessage(arabic, { n }, 'ar-EG', 'rtl'))).toEqual(['z٠', 'o١', 't٢', 'f٣', 'm١١', 'x١٠٠']);
  });

  it('uses other for fractional counts', () => {
    expect(formatMessage('{n, plural, one {# second} other {# seconds}}', { n: 1.5 }, 'en', 'ltr')).toBe('1.5 seconds');
  });

  it('isolates a Latin text param in an RTL message and leaves it alone in LTR', () => {
    expect(formatMessage('{classifier} بواسطة {logo}', { classifier: 'العمر', logo: 'FaceBreak' }, 'ar', 'rtl')).toBe('العمر بواسطة \u2068FaceBreak\u2069');
    expect(formatMessage('{classifier} by {logo}', { classifier: 'Age', logo: 'FaceBreak' }, 'en', 'ltr')).toBe('Age by FaceBreak');
  });

  it('throws MessageParamError on a missing param', () => {
    expect(() => formatMessage('Hi {name}', {}, 'en', 'ltr')).toThrow(MessageParamError);
    expect(() => formatMessage('{n, plural, other {#}}', {}, 'en', 'ltr')).toThrow(MessageParamError);
  });
});

describe('parseMessage', () => {
  it('throws MessageSyntaxError on stray or unclosed braces and bad plurals', () => {
    for (const bad of ['a } b', 'a { b', '{}', '{1x}', '{n, plural, one {#}}', '{n, plural, one {x} other {y}', '{n, select, a {x} other {y}}', '{n, plural, une {x} other {y}}', '{n, plural, other {x} other {y}}']) {
      expect(() => parseMessage(bad)).toThrow(MessageSyntaxError);
    }
  });

  it('keeps # literal outside plurals', () => {
    expect(formatMessage('#1', {}, 'en', 'ltr')).toBe('#1');
  });
});

describe('placeholdersOf', () => {
  it('lists names and kinds, sorted', () => {
    expect([...placeholdersOf('{b} {a, number} {n, plural, one {# {x}} other {#}}').entries()]).toEqual([
      ['a', 'number'],
      ['b', 'text'],
      ['n', 'plural'],
      ['x', 'text'],
    ]);
    expect(placeholdersOf('plain').size).toBe(0);
  });

  it('lists plural selectors', () => {
    expect(pluralSelectorsOf('{n, plural, =1 {a} one {b} other {c}}').get('n')).toEqual(['=1', 'one', 'other']);
  });
});
