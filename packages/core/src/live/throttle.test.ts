import { describe, expect, it } from '@jest/globals';

import { admitOnSchedule, DEFAULT_THROTTLE_TOLERANCE_MS, ScheduleThrottle } from './throttle.ts';

/** A deterministic pseudo-random sequence in [0, 1). */
function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

describe('admitOnSchedule (research A-40)', () => {
  it('admits the first call and schedules the next one period minus tolerance later', () => {
    expect(admitOnSchedule(Number.NEGATIVE_INFINITY, 0, 100, 15)).toBe(85);
  });

  it('rejects calls before the due time', () => {
    expect(admitOnSchedule(85, 84, 100, 15)).toBeUndefined();
  });

  it('keeps the schedule when a call is on time, and resyncs when one is late', () => {
    expect(admitOnSchedule(85, 99, 100, 15)).toBe(185);
    expect(admitOnSchedule(85, 150, 100, 15)).toBe(235);
  });
});

describe('ScheduleThrottle', () => {
  it('defaults to a 40 ms tolerance (A-51)', () => {
    expect(DEFAULT_THROTTLE_TOLERANCE_MS).toBe(40);
  });

  it('rejects a tolerance as long as the period', () => {
    expect(() => new ScheduleThrottle(100, 100)).toThrow(RangeError);
    expect(() => new ScheduleThrottle(0, 0)).toThrow(RangeError);
  });

  it('isDue does not record; record and admit do', () => {
    const t = new ScheduleThrottle(100, 15);
    expect(t.isDue(0)).toBe(true);
    expect(t.isDue(0)).toBe(true);
    t.record(0);
    expect(t.isDue(84)).toBe(false);
    expect(t.admit(85)).toBe(true);
    expect(t.admit(170)).toBe(false);
    t.clear();
    expect(t.admit(171)).toBe(true);
  });

  // The guarantees in throttle.ts, over random call times.
  it.each([1, 2, 3, 4, 5])('never admits faster than the period on average, nor closer than period - tolerance (seed %i)', (seed) => {
    const random = lcg(seed);
    const t = new ScheduleThrottle(100, 15);
    const admitted: number[] = [];
    let now = 0;
    for (let i = 0; i < 2000; i++) {
      now += random() * 60;
      if (t.admit(now)) admitted.push(now);
    }
    const first = admitted[0] ?? 0;
    for (const [n, at] of admitted.entries()) {
      expect(at - first).toBeGreaterThanOrEqual(n * 100 - 15);
      if (n > 0) expect(at - (admitted[n - 1] ?? 0)).toBeGreaterThanOrEqual(85);
    }
  });

  it('admits every third frame of a 30 fps stream whose clock rounds to whole milliseconds', () => {
    const t = new ScheduleThrottle(100, 15);
    const admitted: number[] = [];
    for (let i = 0; i < 300; i++) {
      const now = Math.round((i * 1000) / 30);
      if (t.admit(now)) admitted.push(i);
    }
    expect(admitted).toHaveLength(100);
    expect(admitted.every((i) => i % 3 === 0)).toBe(true);
  });
});
