// The test-only review service and clock (007 contracts/test-launch.md § New test-only surface;
// FR-075, A-25). It counts review requests instead of asking a store, and owns a clock offset so a
// Maestro flow can move time forward (`test-review-advance-hour`). Launch arguments seed the first
// launch and the session start in the past. Production builds replace this module with
// src/testing-stub/fake-review.ts, which always uses the real service and the system clock.
import type { AppVariant, Clock, ReviewPort } from '@facebreak/core';
import { REVIEW_FIRST_LAUNCH_KEY, SYSTEM_CLOCK } from '@facebreak/core';

import type { ReviewLaunchOptions } from '../adapters/launch-args';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const FAKE_REVIEW_KIND = 'FACEBREAK_FAKE_REVIEW';

const MINUTE_MS = 60_000;

export interface FakeReview {
  readonly port: ReviewPort;
  readonly clock: Clock;
  requests(): number;
  advance(ms: number): void;
  subscribe(listener: () => void): () => void;
}

export interface FakeReviewOptions {
  readonly firstLaunchAgoMin?: number;
  readonly appStartAgoMin?: number;
  readonly baseNow?: () => number;
}

export function createFakeReview(options: FakeReviewOptions = {}): FakeReview | null {
  const baseNow = options.baseNow ?? (() => Date.now());
  let offset = 0;
  let count = 0;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    port: {
      request() {
        count += 1;
        notify();
        return Promise.resolve();
      },
    },
    clock: { now: () => baseNow() + offset },
    requests: () => count,
    advance(ms) {
      offset += ms;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** What AppServices needs to build its ReviewTrigger (contracts/review.md § Wiring). */
export interface ReviewSetup {
  readonly kind: 'fake' | 'real';
  readonly port: ReviewPort;
  readonly clock: Clock;
  /** Stored times to use instead of preferences.json's (test seeds only). */
  readonly snapshot: Readonly<Record<string, string>>;
  /** The session start, when seeded in the past. */
  readonly appStartAt?: number;
  readonly fake: FakeReview | null;
}

export interface ReviewSetupOptions {
  readonly review?: ReviewLaunchOptions;
  readonly variant: AppVariant;
  readonly baseNow?: () => number;
}

/** Test variant: the fake unless `review=real`; development: the real service unless `review=fake`. */
export function createReviewSetup(options: ReviewSetupOptions, real: () => ReviewPort): ReviewSetup {
  const wanted = options.review?.kind ?? (options.variant === 'test' ? 'fake' : 'real');
  if (options.variant === 'production' || wanted === 'real') {
    return { kind: 'real', port: real(), clock: SYSTEM_CLOCK, snapshot: {}, fake: null };
  }
  const fake = createFakeReview({ ...(options.baseNow ? { baseNow: options.baseNow } : {}) });
  if (!fake) return { kind: 'real', port: real(), clock: SYSTEM_CLOCK, snapshot: {}, fake: null };
  const now = fake.clock.now();
  const firstLaunch = options.review?.firstLaunchAgoMin;
  const appStart = options.review?.appStartAgoMin;
  return {
    kind: 'fake',
    port: fake.port,
    clock: fake.clock,
    snapshot: firstLaunch !== undefined ? { [REVIEW_FIRST_LAUNCH_KEY]: String(now - firstLaunch * MINUTE_MS) } : {},
    ...(appStart !== undefined ? { appStartAt: now - appStart * MINUTE_MS } : {}),
    fake,
  };
}
