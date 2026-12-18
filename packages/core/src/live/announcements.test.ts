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

describe('AnnouncementGate catch-up of rate-limited changes (FR-030, US5 AC2, SC-006, A-38)', () => {
  it('a result change 2 s after an announcement is announced at 5 s', () => {
    const g = new AnnouncementGate();
    g.startSession();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerLive('Age. B', 'result', 2000)).toBeNull();
    expect(g.pendingDueAtMs()).toBe(5000);
    expect(g.pendingLive(4999)).toBeNull();
    expect(g.pendingLive(5000)).toBe('Age. B');
    expect(g.pendingDueAtMs()).toBeNull();
    expect(g.pendingLive(6000)).toBeNull();
  });

  it('announces only the latest pending text, once (never a queue)', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('Age. B', 'result', 1000);
    g.offerLive('Age. C', 'result', 2000);
    expect(g.pendingLive(5000)).toBe('Age. C');
    expect(g.pendingLive(10_000)).toBeNull();
  });

  it('a no-face 1 s after a result is announced at 5 s if there is still no face', () => {
    const g = new AnnouncementGate();
    g.startSession();
    expect(g.offerLive('Age. A', 'result', 0)).toBe('Age. A');
    expect(g.offerLive('No face detected', 'no-face', 1000)).toBeNull();
    expect(g.pendingLive(5000)).toBe('No face detected');
  });

  it('a lost face that comes back before the limit is not announced as no-face', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('No face detected', 'no-face', 1000);
    g.offerLive('Age. B', 'result', 2000);
    expect(g.pendingLive(5000)).toBe('Age. B');
  });

  it('nothing is announced if the state went back to the last announced text', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('Age. B', 'result', 2000);
    g.offerLive('Age. A', 'result', 3000);
    expect(g.pendingDueAtMs()).toBeNull();
    expect(g.pendingLive(5000)).toBeNull();
  });

  it('nothing is announced when the state became empty meanwhile', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('Age. B', 'result', 2000);
    g.offerLive('', 'result', 3000);
    expect(g.pendingLive(5000)).toBeNull();
  });

  it('the shared 5 s limit still holds after a catch-up announcement', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('Age. B', 'result', 2000);
    expect(g.pendingLive(5000)).toBe('Age. B');
    expect(g.offerLive('No face detected', 'no-face', 6000)).toBeNull();
    expect(g.pendingDueAtMs()).toBe(10_000);
    expect(g.pendingLive(9999)).toBeNull();
    expect(g.pendingLive(10_000)).toBe('No face detected');
  });

  it('a new session drops the pending text', () => {
    const g = new AnnouncementGate();
    g.offerLive('Age. A', 'result', 0);
    g.offerLive('Age. B', 'result', 2000);
    g.startSession();
    expect(g.pendingDueAtMs()).toBeNull();
    expect(g.pendingLive(5000)).toBeNull();
  });
});
