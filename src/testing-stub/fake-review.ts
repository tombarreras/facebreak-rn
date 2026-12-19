// Production replacement for src/testing/fake-review.ts (metro.config.js, 001 research A-34). Same
// exports: always the real review service and the system clock; no fake, no seeds (007 FR-075).
import type { AppVariant, Clock, ReviewPort } from '@facebreak/core';
import { SYSTEM_CLOCK } from '@facebreak/core';

import type { ReviewLaunchOptions } from '../adapters/launch-args';

/** Not the test-only marker: production bundles must never contain it. */
export const FAKE_REVIEW_KIND = 'fake-review-stub';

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

export function createFakeReview(_options: FakeReviewOptions = {}): FakeReview | null {
  return null;
}

export interface ReviewSetup {
  readonly kind: 'fake' | 'real';
  readonly port: ReviewPort;
  readonly clock: Clock;
  readonly snapshot: Readonly<Record<string, string>>;
  readonly appStartAt?: number;
  readonly fake: FakeReview | null;
}

export interface ReviewSetupOptions {
  readonly review?: ReviewLaunchOptions;
  readonly variant: AppVariant;
  readonly baseNow?: () => number;
}

export function createReviewSetup(_options: ReviewSetupOptions, real: () => ReviewPort): ReviewSetup {
  return { kind: 'real', port: real(), clock: SYSTEM_CLOCK, snapshot: {}, fake: null };
}
