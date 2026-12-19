// The test-only review service and clock (007 contracts/test-launch.md; T101; FR-075, A-25).
import { REVIEW_FIRST_LAUNCH_KEY, SYSTEM_CLOCK } from '@facebreak/core';

import { createFakeReview, createReviewSetup, FAKE_REVIEW_KIND } from './fake-review';

const NOW = 1_800_000_000_000;
const realPort = { request: jest.fn(() => Promise.resolve()) };

describe('createFakeReview (007)', () => {
  it('counts requests, notifies, and moves its clock forward', async () => {
    const fake = createFakeReview({ baseNow: () => NOW });
    expect(fake).not.toBeNull();
    const listener = jest.fn();
    fake?.subscribe(listener);
    expect(fake?.clock.now()).toBe(NOW);
    await fake?.port.request();
    expect(fake?.requests()).toBe(1);
    fake?.advance(3_600_000);
    expect(fake?.clock.now()).toBe(NOW + 3_600_000);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('the clock is Date.now() plus the offset by default', () => {
    const fake = createFakeReview();
    fake?.advance(60_000);
    const delta = (fake?.clock.now() ?? 0) - Date.now();
    expect(delta).toBeGreaterThanOrEqual(59_000);
    expect(delta).toBeLessThanOrEqual(60_000);
  });

  it('carries the release-guard marker', () => {
    expect(FAKE_REVIEW_KIND).toBe('FACEBREAK_FAKE_REVIEW');
  });
});

describe('createReviewSetup (007)', () => {
  it('test variant: the fake, seeded from the launch arguments', () => {
    const setup = createReviewSetup({ variant: 'test', review: { firstLaunchAgoMin: 120, appStartAgoMin: 10 }, baseNow: () => NOW }, () => realPort);
    expect(setup.kind).toBe('fake');
    expect(setup.fake).not.toBeNull();
    expect(setup.snapshot).toEqual({ [REVIEW_FIRST_LAUNCH_KEY]: String(NOW - 120 * 60_000) });
    expect(setup.appStartAt).toBe(NOW - 10 * 60_000);
  });

  it('test variant without arguments: the fake, no seeds', () => {
    const setup = createReviewSetup({ variant: 'test', baseNow: () => NOW }, () => realPort);
    expect(setup.kind).toBe('fake');
    expect(setup.snapshot).toEqual({});
    expect(setup).not.toHaveProperty('appStartAt');
  });

  it('review=real, development and production: the real port and the system clock', () => {
    for (const options of [{ variant: 'test' as const, review: { kind: 'real' as const } }, { variant: 'development' as const }, { variant: 'production' as const, review: { kind: 'fake' as const } }]) {
      const setup = createReviewSetup(options, () => realPort);
      expect(setup).toEqual({ kind: 'real', port: realPort, clock: SYSTEM_CLOCK, snapshot: {}, fake: null });
    }
  });
});
