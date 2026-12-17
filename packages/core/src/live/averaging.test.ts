import { describe, expect, it } from '@jest/globals';

import { AveragingWindow } from './averaging.ts';
import { analysisWindowMs } from './settings.ts';

describe('AveragingWindow (FR-017, FR-039)', () => {
  it('averages each label over the samples in the window', () => {
    const w = new AveragingWindow();
    expect(w.merge('m', { a: 0.2, b: 0.8 }, 0, 5000)).toEqual({ a: 0.2, b: 0.8 });
    expect(w.merge('m', { a: 0.4, b: 0.6 }, 1000, 5000)).toEqual({ a: 0.30000000000000004, b: 0.7 });
  });

  it('drops samples older than now − window (a sample exactly at the edge stays)', () => {
    const w = new AveragingWindow();
    w.merge('m', { a: 1 }, 0, 5000);
    expect(w.merge('m', { a: 0 }, 5000, 5000)).toEqual({ a: 0.5 });
    expect(w.merge('m', { a: 0 }, 5001, 5000)).toEqual({ a: 0 });
  });

  it('drops old samples only for the labels being merged, and returns only those labels', () => {
    const w = new AveragingWindow();
    w.merge('m', { a: 1, b: 1 }, 0, 5000);
    expect(w.merge('m', { a: 0 }, 6000, 5000)).toEqual({ a: 0 });
    // b was not merged at 6000, so its sample at 0 is still held; it ages out on b's next merge.
    expect(w.size).toBe(2);
    expect(w.merge('m', { b: 0.5 }, 6000, 5000)).toEqual({ b: 0.5 });
  });

  it('keeps separate histories per model', () => {
    const w = new AveragingWindow();
    w.merge('m1', { a: 1 }, 0, 5000);
    expect(w.merge('m2', { a: 0 }, 0, 5000)).toEqual({ a: 0 });
  });

  it('clear() removes every sample (SC-005)', () => {
    const w = new AveragingWindow();
    w.merge('m1', { a: 1 }, 0, 5000);
    w.merge('m2', { b: 1 }, 0, 5000);
    w.clear();
    expect(w.size).toBe(0);
    expect(w.merge('m1', { a: 0 }, 10, 5000)).toEqual({ a: 0 });
  });

  it('uses round(analysisTimeS) × 1000 as the window', () => {
    expect(analysisWindowMs({ analysisTimeS: 4.6 })).toBe(5000);
  });
});
