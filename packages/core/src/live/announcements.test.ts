import { describe, expect, it } from '@jest/globals';

import { AnnouncementGate } from './announcements.ts';

describe('AnnouncementGate (FR-030, FR-042, SC-006, A-5)', () => {
  it('announces a result, then nothing for 5 s, shared by results and no-face', () => {
    const g = new AnnouncementGate();
    g.startSession();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerLive('Age. B', 'result', 4999)).toBeNull();
    expect(g.offerLive('No face detected', 'no-face', 4999)).toBeNull();
    expect(g.offerLive('Age. B', 'result', 5000)).toBe('Age. B');
  });

  it('never repeats identical text', () => {
    const g = new AnnouncementGate();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerLive('Age. A', 'result', 60_000)).toBeNull();
  });

  it('announces the first no-face after start once', () => {
    const g = new AnnouncementGate();
    g.startSession();
    expect(g.offerLive('No face detected', 'no-face', 0)).toBe('No face detected');
    expect(g.offerLive('No face detected', 'no-face', 10_000)).toBeNull();
    g.startSession();
    expect(g.offerLive('No face detected', 'no-face', 20_000)).toBe('No face detected');
  });

  it('afterwards announces no-face only on a face → no-face change', () => {
    const g = new AnnouncementGate();
    g.startSession();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerLive('No face detected', 'no-face', 6000)).toBe('No face detected');
    expect(g.offerLive('Age. A', 'result', 12_000)).toBe('Age. A');
    // A no-face that is not a change (no-face → no-face) is never announced.
    const h = new AnnouncementGate();
    h.startSession();
    h.offerLive('Age. A', 'result', 0);
    expect(h.offerLive('No face detected', 'no-face', 1000)).toBeNull(); // change, but within 5 s
    expect(h.offerLive('No face detected', 'no-face', 7000)).toBeNull(); // still no face: not a change
  });

  it('one-off messages are always announced and do not use the live limit', () => {
    const g = new AnnouncementGate();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerOneOff('Saved')).toBe('Saved');
    expect(g.offerOneOff('Saved')).toBe('Saved');
    expect(g.offerLive('Age. B', 'result', 5000)).toBe('Age. B');
  });

  it('ignores empty text', () => {
    expect(new AnnouncementGate().offerLive('', 'result', 0)).toBeNull();
  });
});
