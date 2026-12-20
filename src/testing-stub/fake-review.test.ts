import { SYSTEM_CLOCK } from '@facebreak/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createFakeReview, createReviewSetup, FAKE_REVIEW_KIND } from './fake-review';

describe('src/testing-stub/fake-review.ts (007 FR-075)', () => {
  it('has no fake: the real port and the system clock, whatever is asked', () => {
    const real = { request: () => Promise.resolve() };
    expect(createFakeReview({ firstLaunchAgoMin: 120 })).toBeNull();
    expect(createReviewSetup({ variant: 'test', review: { kind: 'fake', firstLaunchAgoMin: 120, appStartAgoMin: 10 } }, () => real)).toEqual({ kind: 'real', port: real, clock: SYSTEM_CLOCK, snapshot: {}, fake: null });
  });

  it('has no marker', () => {
    expect(FAKE_REVIEW_KIND).not.toContain('FACEBREAK_');
    expect(readFileSync(join(__dirname, 'fake-review.ts'), 'utf8')).not.toContain('FACEBREAK_FAKE_REVIEW');
  });
});
