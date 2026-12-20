// 008 FR-013, research A-10, A-11: numbers from the CLDR table (tasks T007). CLDR 49 gives `ar`
// Latin digits by default and `ar-EG` Arabic-Indic digits (research A-30).
import { describe, expect, it } from '@jest/globals';

import { decimalSymbol, formatNumber, groupingOf, latinDigits, localizeDigits, parseLocalizedNumber } from './number.ts';

describe('formatNumber', () => {
  it('groups with the locale pattern and minimum grouping digits', () => {
    expect(formatNumber(1234567, 'en')).toBe('1,234,567');
    expect(formatNumber(1234567, 'de')).toBe('1.234.567');
    expect(formatNumber(1234567, 'hi')).toBe('12,34,567');
    // es: minimumGroupingDigits 2 → 4-digit numbers are not grouped.
    expect(formatNumber(1234, 'es')).toBe('1234');
    expect(formatNumber(12345, 'es')).toBe('12.345');
    expect(formatNumber(999, 'en')).toBe('999');
  });

  it('shows fraction digits only when the value has them, up to maxFractionDigits', () => {
    expect(formatNumber(2, 'en')).toBe('2');
    expect(formatNumber(2.5, 'en')).toBe('2.5');
    expect(formatNumber(2.5, 'de')).toBe('2,5');
    expect(formatNumber(2.25, 'en', { maxFractionDigits: 1 })).toBe('2.3');
    expect(formatNumber(2.04, 'en', { maxFractionDigits: 1 })).toBe('2');
    expect(formatNumber(-3, 'en')).toBe('-3');
  });

  it('uses the default numbering system digits', () => {
    expect(formatNumber(45, 'ar')).toBe('45');
    expect(formatNumber(45, 'ar-EG')).toBe('٤٥');
    expect(formatNumber(2.5, 'ar-EG')).toBe('٢٫٥');
    expect(formatNumber(45, 'fa')).toBe('۴۵');
    expect(formatNumber(45, 'bn')).toBe('৪৫');
    expect(formatNumber(45, 'ja')).toBe('45');
  });

  it('rejects non-finite numbers', () => {
    expect(() => formatNumber(Number.NaN, 'en')).toThrow(RangeError);
  });
});

describe('grouping, digits and symbols', () => {
  it('reads grouping sizes', () => {
    expect(groupingOf('#,##0.###')).toEqual({ primary: 3, secondary: 3 });
    expect(groupingOf('#,##,##0.###')).toEqual({ primary: 3, secondary: 2 });
    expect(groupingOf('0')).toEqual({ primary: 0, secondary: 0 });
  });

  it('localizes and delocalizes digits', () => {
    expect(localizeDigits('12', 'ar-EG')).toBe('١٢');
    expect(localizeDigits('12', 'en')).toBe('12');
    expect(latinDigits('١٢ ۳۴')).toBe('12 34');
  });

  it('gives the decimal symbol', () => {
    expect(decimalSymbol('ar-EG')).toBe('٫');
    expect(decimalSymbol('ar')).toBe('.');
    expect(decimalSymbol('de')).toBe(',');
    expect(decimalSymbol('en')).toBe('.');
  });
});

describe('parseLocalizedNumber (A-11)', () => {
  it('accepts Latin, Arabic-Indic and Extended digits with . or the locale symbol', () => {
    expect(parseLocalizedNumber('2.5', 'en')).toBe(2.5);
    expect(parseLocalizedNumber(' 2,5 ', 'de')).toBe(2.5);
    expect(parseLocalizedNumber('2.5', 'de')).toBe(2.5);
    expect(parseLocalizedNumber('٢٫٥', 'ar-EG')).toBe(2.5);
    expect(parseLocalizedNumber('۱۲', 'fa')).toBe(12);
    expect(parseLocalizedNumber('١٠', 'ar')).toBe(10);
  });

  it('rejects junk', () => {
    for (const junk of ['', ' ', 'abc', '1,5', '-1', '1e3', '1.2.3', '1.', '.5', '1 000']) expect([junk, parseLocalizedNumber(junk, 'en')]).toEqual([junk, null]);
  });
});
