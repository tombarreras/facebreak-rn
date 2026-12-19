# Contract: in-app review trigger, port and wiring

## Core (`packages/core/src/review/`: `trigger.ts`, `index.ts`, tests)

```ts
export interface Clock { now(): number }
export const SYSTEM_CLOCK: Clock;                // Date.now
export const REVIEW_STREAK = 6;
export const REVIEW_MIN_SINCE_FIRST_LAUNCH_MS = 3_600_000;
export const REVIEW_MIN_SINCE_APP_START_MS = 300_000;
export const REVIEW_MIN_BETWEEN_REQUESTS_MS = 3_600_000;
export const REVIEW_FIRST_LAUNCH_KEY = 'review.firstLaunchAt';
export const REVIEW_LAST_REQUEST_KEY = 'review.lastRequestAt';

export type InteractionKind = 'button' | 'settings' | 'share' | 'gallery' | 'takePicture' | 'lensSwitch' | 'zoomPan' | 'lockedClassifier' | 'retry' | 'premium';

export class ReviewTrigger {
  constructor(deps: {
    clock: Clock;
    snapshot: Readonly<Record<string, string>>;  // persisted times (from preferences.json)
    writer: PreferenceWriter;                     // settings-core.md
    enabled: () => boolean;                       // SettingsController.values().inAppReview
  });
  sessionStarted(): void;                         // once per cold start
  classifierChanged(): { request: boolean };      // a different, unlocked classifier (A-11)
  otherInteraction(kind: InteractionKind): void;
  readonly streak: number;                        // for tests and diagnostics
}

export interface ReviewPort { request(): Promise<void> }   // never rejects; result unknown (FR-074)
```

Rules: data-model.md § Review prompt state. Jest cases (FR-073, SC-003): spec US7 AC1–AC8; 59 vs 60
minutes since first launch; 4 vs 5 minutes since start; 30 vs 60 minutes since last request across a
simulated restart (new trigger from the written snapshot); disabled never requests; the 7th, 8th
change after a time-blocked 6th requests once the time is met (A-1); each `InteractionKind` resets;
corrupt stored times → treated as missing (first launch = now); clock moved back (future first-launch
and last-request) → clamped and persisted (A-12); streak never exceeds 6.

## Adapter (`src/adapters/review/store-review.ts`)

```ts
export function createStoreReview(deps?: { requestReview?: () => Promise<void>; isAvailable?: () => Promise<boolean>; delayMs?: number }): ReviewPort;
```

Wraps `expo-store-review` 58.0.3 (`isAvailableAsync`, `requestReview`) after a 1000 ms delay (A-13);
swallows every error. Never calls `StoreReview.storeUrl` or opens the store page (FR-074).

## Wiring (`src/ui/review/review-interactions.ts`)

`AppServices` owns one `ReviewTrigger` (started in `createAppServices`) and one `ReviewPort` (real,
or the fake in test builds) and exposes:

```ts
interface ReviewInteractions {
  classifierChosen(result: { changed: boolean; openPremium: boolean }): void; // change → classifierChanged; openPremium → otherInteraction('lockedClassifier')
  interaction(kind: InteractionKind): void;
}
```

Call sites: the live and still bottom bars (Gallery, Take Picture, lens switch, Share, Live),
the top bar (Premium indicator, Settings gear), retry buttons, still gestures (`gesture-ended` →
`zoomPan`), Premium screen buttons. Not called from `AppState` changes or rotation (FR-071).
A Jest test renders both screens with a spy and taps every control once.
