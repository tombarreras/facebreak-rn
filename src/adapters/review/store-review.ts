// The real review port (007 contracts/review.md § Adapter; FR-070, FR-074, A-13): asks the store or
// the system to show its own review prompt through expo-store-review, after a short delay so the
// prompt does not interrupt the tap that triggered it. Whether a prompt appears is up to the store;
// the app learns nothing back, never opens the store page and never calls `storeUrl`.
import type { ReviewPort } from '@facebreak/core';
import * as StoreReview from 'expo-store-review';

export const REVIEW_REQUEST_DELAY_MS = 1000;

export interface StoreReviewDeps {
  readonly requestReview?: () => Promise<void>;
  readonly isAvailable?: () => Promise<boolean>;
  readonly delayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createStoreReview(deps: StoreReviewDeps = {}): ReviewPort {
  const requestReview = deps.requestReview ?? (() => StoreReview.requestReview());
  const isAvailable = deps.isAvailable ?? (() => StoreReview.isAvailableAsync());
  const delayMs = deps.delayMs ?? REVIEW_REQUEST_DELAY_MS;
  const sleep = deps.sleep ?? defaultSleep;
  return {
    async request(): Promise<void> {
      try {
        await sleep(delayMs);
        if (!(await isAvailable())) return;
        await requestReview();
      } catch {
        // FR-074: the result is unknown and failures are ignored.
      }
    },
  };
}
