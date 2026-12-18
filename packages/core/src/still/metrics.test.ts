import { describe, expect, it } from '@jest/globals';

import { StillMetrics } from './metrics.ts';

function clock(): { now: () => number; set: (t: number) => void } {
  let t = 0;
  return { now: () => t, set: (v) => (t = v) };
}

describe('StillMetrics (data-model.md § Metrics)', () => {
  it('records timestamps and counts from the injected clock', () => {
    const c = clock();
    const m = new StillMetrics(c.now);
    expect(m.snapshot()).toMatchObject({ requests: 0, appliedResults: 0, firstResultMs: null, lastResultMs: null });
    c.set(100);
    m.pickConfirmed();
    c.set(300);
    m.imageShown();
    m.requestIssued();
    c.set(1300);
    m.resultApplied();
    expect(m.snapshot()).toMatchObject({ pickConfirmedAt: 100, imageShownAt: 300, firstResultAt: 1300, lastResultAt: 1300, requests: 1, appliedResults: 1, firstResultMs: 1200 });
    c.set(2000);
    m.gestureEnded();
    m.requestIssued();
    c.set(2450);
    m.resultApplied();
    expect(m.snapshot()).toMatchObject({ lastGestureEndAt: 2000, lastResultAt: 2450, firstResultAt: 1300, firstResultMs: 1200, lastResultMs: 450, requests: 2, appliedResults: 2 });
  });

  it('a new pick restarts the first-result timing', () => {
    const c = clock();
    const m = new StillMetrics(c.now);
    m.pickConfirmed();
    c.set(10);
    m.resultApplied();
    c.set(100);
    m.pickConfirmed();
    expect(m.snapshot().firstResultMs).toBeNull();
    c.set(160);
    m.resultApplied();
    expect(m.snapshot().firstResultMs).toBe(60);
  });

  it('no last-result time while the result after a gesture is outstanding', () => {
    const c = clock();
    const m = new StillMetrics(c.now);
    m.resultApplied();
    c.set(50);
    m.gestureEnded();
    expect(m.snapshot().lastResultMs).toBeNull();
  });

  it('holds only numbers: no image data or result text', () => {
    const snapshot = new StillMetrics(() => 1).snapshot();
    for (const value of Object.values(snapshot)) expect(value === null || typeof value === 'number').toBe(true);
  });
});
