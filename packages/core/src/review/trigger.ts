// The in-app review prompt's rules (007 data-model.md § Review prompt state, contracts/review.md;
// FR-070 to FR-073), ported from the native Review.kt: six classifier changes in a row with no other
// control in between, at least an hour since the first launch, five minutes since the app started and
// an hour since the last request. The streak saturates at 6 and is re-checked on every later change
// (A-1); backgrounding and rotation do nothing (A-2, FR-071); a clock moved backwards is clamped and
// written back (A-12). Pure: the clock, the stored times and the enabled flag are injected.
import type { PreferenceWriter } from '../settings/controller.ts';

export interface Clock {
  now(): number;
}

export const SYSTEM_CLOCK: Clock = { now: () => Date.now() };

export const REVIEW_STREAK = 6;
export const REVIEW_MIN_SINCE_FIRST_LAUNCH_MS = 3_600_000;
export const REVIEW_MIN_SINCE_APP_START_MS = 300_000;
export const REVIEW_MIN_BETWEEN_REQUESTS_MS = 3_600_000;
export const REVIEW_FIRST_LAUNCH_KEY = 'review.firstLaunchAt';
export const REVIEW_LAST_REQUEST_KEY = 'review.lastRequestAt';

/** FR-071: the controls other than the classifier picker; each resets the streak. */
export type InteractionKind = 'button' | 'settings' | 'share' | 'gallery' | 'takePicture' | 'lensSwitch' | 'zoomPan' | 'lockedClassifier' | 'retry' | 'premium';

export const INTERACTION_KINDS: readonly InteractionKind[] = ['button', 'settings', 'share', 'gallery', 'takePicture', 'lensSwitch', 'zoomPan', 'lockedClassifier', 'retry', 'premium'];

/** Asks the store or the system for a review; never rejects, and the result is unknown (FR-074). */
export interface ReviewPort {
  request(): Promise<void>;
}

export interface ReviewTriggerDeps {
  readonly clock: Clock;
  /** The persisted times, as read from preferences.json. */
  readonly snapshot: Readonly<Record<string, string>>;
  readonly writer: PreferenceWriter;
  /** SettingsController.values().inAppReview, read at evaluation time. */
  readonly enabled: () => boolean;
}

/** A stored epoch-ms time, or null when missing or corrupt. */
export function parseStoredTime(value: string | undefined): number | null {
  if (typeof value !== 'string' || !/^\d{1,16}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) ? n : null;
}

export class ReviewTrigger {
  private readonly deps: ReviewTriggerDeps;
  private firstLaunchAt: number | null;
  private lastRequestAt: number | null;
  private appStartAt: number | null = null;
  private count = 0;
  private readonly listeners = new Set<() => void>();

  constructor(deps: ReviewTriggerDeps) {
    this.deps = deps;
    this.firstLaunchAt = parseStoredTime(deps.snapshot[REVIEW_FIRST_LAUNCH_KEY]);
    this.lastRequestAt = parseStoredTime(deps.snapshot[REVIEW_LAST_REQUEST_KEY]);
  }

  /** The current streak (0–6), for tests and diagnostics. */
  get streak(): number {
    return this.count;
  }

  /** Called after every streak change (test diagnostics). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Once per cold start: a new session (FR-072). `at` defaults to now; test builds pass an earlier
   * start (contracts/test-launch.md `reviewAppStartAgoMin`).
   */
  sessionStarted(at?: number): void {
    const now = this.deps.clock.now();
    this.appStartAt = at ?? now;
    this.setStreak(0);
    if (this.firstLaunchAt === null || this.firstLaunchAt > now) {
      // First launch, a corrupt time, or a clock moved backwards (A-12): measured from now.
      this.firstLaunchAt = now;
      this.write(REVIEW_FIRST_LAUNCH_KEY, now);
    }
    if (this.lastRequestAt !== null && this.lastRequestAt > now) {
      this.lastRequestAt = now;
      this.write(REVIEW_LAST_REQUEST_KEY, now);
    }
  }

  /** A different, unlocked classifier was chosen (A-11). */
  classifierChanged(): { readonly request: boolean } {
    this.setStreak(Math.min(this.count + 1, REVIEW_STREAK));
    return { request: this.evaluate() };
  }

  /** Any other control (FR-071): the streak starts again. */
  otherInteraction(_kind: InteractionKind): void {
    this.setStreak(0);
  }

  private evaluate(): boolean {
    if (this.count < REVIEW_STREAK) return false;
    let enabled = false;
    try {
      enabled = this.deps.enabled();
    } catch {
      enabled = false;
    }
    if (!enabled) return false;
    const now = this.deps.clock.now();
    const first = Math.min(this.firstLaunchAt ?? now, now);
    const start = Math.min(this.appStartAt ?? now, now);
    const last = this.lastRequestAt === null ? null : Math.min(this.lastRequestAt, now);
    if (now - first < REVIEW_MIN_SINCE_FIRST_LAUNCH_MS) return false;
    if (now - start < REVIEW_MIN_SINCE_APP_START_MS) return false;
    if (last !== null && now - last < REVIEW_MIN_BETWEEN_REQUESTS_MS) return false;
    // A-13: the request counts at trigger time, whatever the store shows.
    this.lastRequestAt = now;
    this.write(REVIEW_LAST_REQUEST_KEY, now);
    this.setStreak(0);
    return true;
  }

  private setStreak(value: number): void {
    if (value === this.count) return;
    this.count = value;
    for (const listener of [...this.listeners]) listener();
  }

  private write(key: string, value: number): void {
    try {
      this.deps.writer.write(key, String(value)).catch(() => undefined);
    } catch {
      // A failed write is ignored: the time is kept for this session.
    }
  }
}
