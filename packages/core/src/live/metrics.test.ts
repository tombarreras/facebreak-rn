import { describe, expect, it } from '@jest/globals';

import { LiveMetrics } from './metrics.ts';

describe('LiveMetrics (FR-021, research §12)', () => {
  it('measures the time from the first face frame to the first result', () => {
    const m = new LiveMetrics();
    m.frameProcessed(0);
    m.boxUpdated(100);
    m.boxUpdated(150);
    m.resultPublished(400);
    m.resultPublished(500);
    expect(m.snapshot().firstResultMs).toBe(300);
  });

  it('gives rolling 2 s rates, dropped and processed counts', () => {
    const m = new LiveMetrics();
    for (let t = 0; t <= 3000; t += 100) {
      m.frameProcessed(t);
      m.boxUpdated(t);
      if (t % 200 === 0) m.resultPublished(t);
    }
    m.frameDropped();
    m.frameDropped();
    const s = m.snapshot();
    expect(s.boxUpdatesPerSecond).toBe(10);
    expect(s.resultsPerSecond).toBe(5);
    expect(s.droppedFrames).toBe(2);
    expect(s.processedFrames).toBe(31);
  });

  it('resets everything (camera restarted)', () => {
    const m = new LiveMetrics();
    m.boxUpdated(0);
    m.resultPublished(10);
    m.frameDropped();
    m.reset();
    expect(m.snapshot()).toEqual({ firstResultMs: null, resultsPerSecond: 0, boxUpdatesPerSecond: 0, droppedFrames: 0, processedFrames: 0 });
  });

  it('holds only numbers', () => {
    const m = new LiveMetrics();
    m.boxUpdated(0);
    m.resultPublished(10);
    for (const value of Object.values(m.snapshot())) expect(value === null || typeof value === 'number').toBe(true);
  });
});
