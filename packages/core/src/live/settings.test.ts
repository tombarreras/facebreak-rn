import { describe, expect, it, jest } from '@jest/globals';

import { analysisWindowMs, CONSTANT_SETTINGS, DEFAULT_LIVE_SETTINGS } from './settings.ts';

describe('DEFAULT_LIVE_SETTINGS', () => {
  it('equals the native defaults (data-model.md LiveSettings)', () => {
    expect(DEFAULT_LIVE_SETTINGS).toEqual({
      boxColor: '#00FF00',
      boxWidthPx: 5,
      textColor: '#FFFFFF',
      fontScale: 1.0,
      performanceMode: 'fast',
      analysisTimeS: 5,
    });
  });
});

describe('CONSTANT_SETTINGS', () => {
  it('returns the defaults', () => {
    expect(CONSTANT_SETTINGS.get()).toBe(DEFAULT_LIVE_SETTINGS);
  });

  it('returns a working unsubscribe and never calls the listener', () => {
    const listener = jest.fn();
    const unsubscribe = CONSTANT_SETTINGS.subscribe(listener);
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('analysisWindowMs', () => {
  it('rounds the analysis time to whole seconds, as native', () => {
    expect(analysisWindowMs({ analysisTimeS: 5 })).toBe(5000);
    expect(analysisWindowMs({ analysisTimeS: 4.6 })).toBe(5000);
    expect(analysisWindowMs({ analysisTimeS: 2.4 })).toBe(2000);
  });
});
