// Still-screen timings and counts for the test diagnostics (data-model.md § Metrics; SC-001 and
// SC-002 CI bounds; research §13). Counts and times only: never image data or result text.

export interface StillMetricsSnapshot {
  /** The picker or capture UI returned an image (ms, injected clock). */
  readonly pickConfirmedAt: number | null;
  readonly imageShownAt: number | null;
  /** The first result applied after the latest pick. */
  readonly firstResultAt: number | null;
  /** The latest gesture end or viewport preset. */
  readonly lastGestureEndAt: number | null;
  readonly lastResultAt: number | null;
  /** Classification requests issued. */
  readonly requests: number;
  /** Outcomes applied (latest request only). */
  readonly appliedResults: number;
  /** pick confirmed → first result, or null. */
  readonly firstResultMs: number | null;
  /** gesture end → the result after it, or null. */
  readonly lastResultMs: number | null;
}

export class StillMetrics {
  private pickConfirmedAt: number | null = null;
  private imageShownAt: number | null = null;
  private firstResultAt: number | null = null;
  private lastGestureEndAt: number | null = null;
  private lastResultAt: number | null = null;
  private requests = 0;
  private appliedResults = 0;

  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  pickConfirmed(): void {
    this.pickConfirmedAt = this.now();
    this.imageShownAt = null;
    this.firstResultAt = null;
  }

  imageShown(): void {
    this.imageShownAt = this.now();
  }

  requestIssued(): void {
    this.requests += 1;
  }

  gestureEnded(): void {
    this.lastGestureEndAt = this.now();
  }

  resultApplied(): void {
    const t = this.now();
    this.appliedResults += 1;
    this.lastResultAt = t;
    if (this.firstResultAt === null && this.pickConfirmedAt !== null) this.firstResultAt = t;
  }

  snapshot(): StillMetricsSnapshot {
    const firstResultMs = this.firstResultAt !== null && this.pickConfirmedAt !== null ? this.firstResultAt - this.pickConfirmedAt : null;
    const lastResultMs =
      this.lastResultAt !== null && this.lastGestureEndAt !== null && this.lastResultAt >= this.lastGestureEndAt ? this.lastResultAt - this.lastGestureEndAt : null;
    return {
      pickConfirmedAt: this.pickConfirmedAt,
      imageShownAt: this.imageShownAt,
      firstResultAt: this.firstResultAt,
      lastGestureEndAt: this.lastGestureEndAt,
      lastResultAt: this.lastResultAt,
      requests: this.requests,
      appliedResults: this.appliedResults,
      firstResultMs,
      lastResultMs,
    };
  }
}
