import { describe, expect, it } from '@jest/globals';

import { messagesFor } from '../i18n/locales.ts';
import { formatNumber } from '../i18n/number.ts';
import { integerSamples, requiredCategories } from '../i18n/plural.ts';
import { formatNumberSetting, formatSettingValue, parseNumberSetting } from './parse.ts';

describe('parseNumberSetting: box line width (FR-010, FR-015, FR-017, A-4, A-9)', () => {
  it.each([
    ['abc', 'notNumber'],
    ['', 'empty'],
    ['   ', 'empty'],
    ['0', 'outOfRange'],
    ['0.9', 'outOfRange'],
    ['20.1', 'outOfRange'],
    ['50', 'outOfRange'],
    ['-5', 'notNumber'],
    ['+5', 'notNumber'],
    ['1e1', 'notNumber'],
    ['7.55', 'tooManyDecimals'],
    ['1,000', 'notNumber'],
    ['7,5', 'notNumber'],
    ['5.', 'notNumber'],
    ['.5', 'notNumber'],
  ])('refuses %j with "." as the separator (%s)', (text, reason) => {
    expect(parseNumberSetting('boxLineWidth', text, '.')).toEqual({ ok: false, reason });
  });

  it.each([
    ['1', 1],
    ['20', 20],
    ['7.5', 7.5],
    [' 12 ', 12],
    ['05', 5],
    ['20.0', 20],
  ])('accepts %j as %d', (text, value) => {
    expect(parseNumberSetting('boxLineWidth', text, '.')).toEqual({ ok: true, value });
  });

  it('accepts the locale separator and "." on a comma locale', () => {
    expect(parseNumberSetting('boxLineWidth', '7,5', ',')).toEqual({ ok: true, value: 7.5 });
    expect(parseNumberSetting('boxLineWidth', '7.5', ',')).toEqual({ ok: true, value: 7.5 });
    expect(parseNumberSetting('boxLineWidth', '1,000', ',')).toEqual({ ok: false, reason: 'tooManyDecimals' });
    expect(parseNumberSetting('boxLineWidth', '7,55', ',')).toEqual({ ok: false, reason: 'tooManyDecimals' });
  });

  it('treats an unusual separator literally (no regular-expression meaning)', () => {
    expect(parseNumberSetting('boxLineWidth', '7٫5', '٫')).toEqual({ ok: true, value: 7.5 });
    expect(parseNumberSetting('boxLineWidth', '7x5', '*')).toEqual({ ok: false, reason: 'notNumber' });
  });
});

describe('parseNumberSetting: analysis time', () => {
  it.each([
    ['1', 1],
    ['30', 30],
    ['10', 10],
  ])('accepts %j', (text, value) => {
    expect(parseNumberSetting('analysisTime', text, '.')).toEqual({ ok: true, value });
  });

  it.each([
    ['0', 'outOfRange'],
    ['31', 'outOfRange'],
    ['2.5', 'tooManyDecimals'],
    ['2,5', 'notNumber'],
    ['', 'empty'],
    ['x', 'notNumber'],
  ])('refuses %j (%s)', (text, reason) => {
    expect(parseNumberSetting('analysisTime', text, '.')).toEqual({ ok: false, reason });
  });

  it('refuses "2,5" with a comma separator too: no decimals at all', () => {
    expect(parseNumberSetting('analysisTime', '2,5', ',')).toEqual({ ok: false, reason: 'tooManyDecimals' });
  });
});

describe('formatNumberSetting', () => {
  it('shows the value with the locale separator', () => {
    expect(formatNumberSetting(7.5, ',')).toBe('7,5');
    expect(formatNumberSetting(7.5, '.')).toBe('7.5');
    expect(formatNumberSetting(12, ',')).toBe('12');
  });
});

// 008 FR-013, FR-014: summaries use the locale's digits and the plural analysis-time message.
describe('formatSettingValue (008)', () => {
  it('renders the English plural: 1 second, 2 seconds', () => {
    const en = messagesFor('en');
    expect(formatSettingValue('analysisTime', 1, en, 'en')).toBe('1 second');
    expect(formatSettingValue('analysisTime', 2, en, 'en')).toBe('2 seconds');
    expect(formatSettingValue('boxLineWidth', 7.5, en, 'en')).toBe('7.5');
  });

  it('uses the locale digits and decimal symbol', () => {
    expect(formatSettingValue('boxLineWidth', 7.5, messagesFor('de'), 'de')).toBe('7,5');
    expect(formatSettingValue('boxLineWidth', 7.5, messagesFor('ar-EG'), 'ar-EG')).toBe('٧٫٥');
    expect(formatSettingValue('boxLineWidth', 12, messagesFor('fa'), 'fa')).toBe('۱۲');
  });

  // Every integer sample of every category the language needs renders a value with that number in
  // the locale's digits (the message's own plural, or English while the locale has no translation).
  it.each(['ar', 'pl', 'ru', 'lt', 'lv', 'mt'] as const)('renders every required plural category in %s', (tag) => {
    const messages = messagesFor(tag);
    for (const category of requiredCategories(tag)) {
      const sample = integerSamples(tag, category).find((n) => n >= 1 && n <= 30);
      if (sample === undefined) continue;
      const text = formatSettingValue('analysisTime', sample, messages, tag);
      expect(text).toContain(formatNumber(sample, tag));
      expect(text).not.toMatch(/[{}#]/);
    }
  });

  it('parses the locale digits a keyboard types (A-11)', () => {
    expect(parseNumberSetting('analysisTime', '١٥', '٫')).toEqual({ ok: true, value: 15 });
    expect(parseNumberSetting('boxLineWidth', '۷٫۵', '٫')).toEqual({ ok: true, value: 7.5 });
  });
});
