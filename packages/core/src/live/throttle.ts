// Schedule-based rate limiting with a timing tolerance (002 research A-40, A-41).
//
// A strict "at least periodMs since the last run" check loses a whole frame interval whenever the
// frame that is nominally on time arrives a little early: with 30 fps frames and a 100 ms period the
// third frame lands at 99 or 101 ms, so the rate falls between 7.5 and 10 per second. This throttle
// keeps a schedule instead: a run is due every `periodMs`, and a frame up to `toleranceMs` early
// still counts as on time. Guarantees, for any input:
// - consecutive admitted times are at least `periodMs - toleranceMs` apart;
// - the n-th admitted time is at least `(n - 1) * periodMs - toleranceMs` after the first, so the
//   long-run rate never exceeds 1000 / periodMs per second.

/** Frame-timing jitter the classification throttle absorbs: about half a 30 fps frame interval. */
export const DEFAULT_THROTTLE_TOLERANCE_MS = 15;

/**
 * Returns the next due time if `nowMs` is admitted, or undefined if it is too early. `dueMs` is the
 * current due time (`-Infinity` when nothing has run yet).
 */
export function admitOnSchedule(dueMs: number, nowMs: number, periodMs: number, toleranceMs: number): number | undefined {
  if (nowMs < dueMs) return undefined;
  return Math.max(dueMs + periodMs, nowMs + periodMs - toleranceMs);
}

/** A stateful wrapper around `admitOnSchedule`. */
export class ScheduleThrottle {
  private readonly periodMs: number;
  private readonly toleranceMs: number;
  private dueMs = Number.NEGATIVE_INFINITY;

  constructor(periodMs: number, toleranceMs: number) {
    this.periodMs = periodMs;
    this.toleranceMs = toleranceMs;
    if (!(periodMs > 0) || !(toleranceMs >= 0) || toleranceMs >= periodMs) {
      throw new RangeError(`invalid throttle: period ${periodMs} ms, tolerance ${toleranceMs} ms`);
    }
  }

  /** True when a run at `nowMs` is due; does not record it (see `record`). */
  isDue(nowMs: number): boolean {
    return nowMs >= this.dueMs;
  }

  /** Records a run at `nowMs`, which must be due. */
  record(nowMs: number): void {
    this.dueMs = admitOnSchedule(this.dueMs, nowMs, this.periodMs, this.toleranceMs) ?? this.dueMs;
  }

  /** Checks and records in one step. */
  admit(nowMs: number): boolean {
    if (!this.isDue(nowMs)) return false;
    this.record(nowMs);
    return true;
  }

  /** Forgets the schedule: the next call is due at once. */
  clear(): void {
    this.dueMs = Number.NEGATIVE_INFINITY;
  }
}
