import { describe, expect, it } from '@jest/globals';

import { formatNumberSetting, parseNumberSetting } from './parse.ts';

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
