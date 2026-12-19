// Production replacement for src/testing/review-test-controls.tsx (metro.config.js, 001 research
// A-34). Same exports; renders nothing (007 FR-075).

/** Not the test-only marker: production bundles must never contain it. */
export const REVIEW_TEST_CONTROLS_KIND = 'review-test-controls-stub';

export const ADVANCE_MS = 60 * 60_000;

export interface ReviewTestHooks {
  requests(): number;
  advance(ms: number): void;
  subscribe(listener: () => void): () => void;
}

export interface ReviewStreakSource {
  readonly streak: number;
  subscribe(listener: () => void): () => void;
}

export interface ReviewTestControlsProps {
  readonly fake: ReviewTestHooks | null;
  readonly trigger: ReviewStreakSource;
}

export function ReviewTestControls(_props: ReviewTestControlsProps) {
  return null;
}
