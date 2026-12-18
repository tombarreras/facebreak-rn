import { describe, expect, it } from '@jest/globals';

import { formatPercent } from './percent.ts';

const NBSP = ' ';

describe('formatPercent (contracts/strings.md § Percent formatting, research §3)', () => {
  it('formats the contract table in en and es', () => {
    expect(formatPercent(0.125, 'en')).toBe('12%');
    expect(formatPercent(0.625, 'en')).toBe('62%');
    expect(formatPercent(1, 'en')).toBe('100%');
    expect(formatPercent(0.125, 'es')).toBe(`12${NBSP}%`);
    expect(formatPercent(0.625, 'es')).toBe(`62${NBSP}%`);
    expect(formatPercent(1, 'es')).toBe(`100${NBSP}%`);
  });

  it('rounds the exact float32 ties to even', () => {
    expect(formatPercent(0.125, 'en')).toBe('12%');
    expect(formatPercent(0.375, 'en')).toBe('38%');
    expect(formatPercent(0.625, 'en')).toBe('62%');
    expect(formatPercent(0.875, 'en')).toBe('88%');
    for (const v of [0.125, 0.375, 0.625, 0.875]) expect(Math.fround(v)).toBe(v);
  });

  it('rounds doubles whose shortest decimal is a tie to even', () => {
    expect(formatPercent(0.015, 'en')).toBe('2%');
    expect(formatPercent(0.025, 'en')).toBe('2%');
    expect(formatPercent(0.035, 'en')).toBe('4%');
  });

  it('rounds a widened float32 just off a decimal tie by its value, not to even', () => {
    expect(Math.fround(0.015)).toBeLessThan(0.015);
    expect(formatPercent(Math.fround(0.015), 'en')).toBe('1%');
    expect(Math.fround(0.165)).toBeGreaterThan(0.165);
    expect(formatPercent(Math.fround(0.165), 'en')).toBe('17%');
    expect(formatPercent(Math.fround(0.005), 'en')).toBe('0%');
  });

  it('formats zero, small and large values', () => {
    expect(formatPercent(0, 'en')).toBe('0%');
    expect(formatPercent(1e-9, 'en')).toBe('0%');
    expect(formatPercent(0.9999, 'en')).toBe('100%');
    expect(formatPercent(0.4449999, 'en')).toBe('44%');
    expect(formatPercent(12.34, 'en')).toBe('1234%');
  });

  it('throws on NaN and infinities', () => {
    expect(() => formatPercent(Number.NaN, 'en')).toThrow(RangeError);
    expect(() => formatPercent(Number.POSITIVE_INFINITY, 'en')).toThrow(RangeError);
    expect(() => formatPercent(Number.NEGATIVE_INFINITY, 'es')).toThrow(RangeError);
  });
});
