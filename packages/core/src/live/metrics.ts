// Live performance metrics (data-model.md LiveMetrics; research §12). Numbers only: no frame,
// crop or result is stored (FR-021).

export interface LiveMetricsSnapshot {
  /**
   * From the capture of the first face frame to the publication of the first result lines (clock
   * time, T104), or null before the first result.
   */
  readonly firstResultMs: number | null;
  /** Results in the last 2 s, per second. */
  readonly resultsPerSecond: number;
  /** Box updates in the last 2 s, per second. */
  readonly boxUpdatesPerSecond: number;
  readonly droppedFrames: number;
  readonly processedFrames: number;
}

export const METRICS_WINDOW_MS = 2000;

export const EMPTY_METRICS: LiveMetricsSnapshot = {
  firstResultMs: null,
  resultsPerSecond: 0,
  boxUpdatesPerSecond: 0,
  droppedFrames: 0,
  processedFrames: 0,
};

export class LiveMetrics {
  private firstFaceAtMs: number | null = null;
  private firstResultMs: number | null = null;
  private results: number[] = [];
  private boxUpdates: number[] = [];
  private latestMs = Number.NEGATIVE_INFINITY;
  private dropped = 0;
  private processed = 0;

  /** A frame was handled (not dropped). */
  frameProcessed(timestampMs: number): void {
    this.processed += 1;
    this.see(timestampMs);
  }

  frameDropped(): void {
    this.dropped += 1;
  }

  /** The box was drawn on a face frame. */
  boxUpdated(timestampMs: number): void {
    if (this.firstFaceAtMs === null) this.firstFaceAtMs = timestampMs;
    this.boxUpdates.push(timestampMs);
    this.see(timestampMs);
  }

  /**
   * New result lines were published for the frame captured at `timestampMs`, at clock time
   * `publishedAtMs` (same clock as frame timestamps). The first result usually comes from the first
   * face frame itself, so the latency must use the publication time (T104).
   */
  resultPublished(timestampMs: number, publishedAtMs = timestampMs): void {
    if (this.firstResultMs === null && this.firstFaceAtMs !== null) this.firstResultMs = publishedAtMs - this.firstFaceAtMs;
    this.results.push(timestampMs);
    this.see(timestampMs);
  }

  /** Starts over (camera restarted). */
  reset(): void {
    this.firstFaceAtMs = null;
    this.firstResultMs = null;
    this.results = [];
    this.boxUpdates = [];
    this.latestMs = Number.NEGATIVE_INFINITY;
    this.dropped = 0;
    this.processed = 0;
  }

  snapshot(): LiveMetricsSnapshot {
    const since = this.latestMs - METRICS_WINDOW_MS;
    const perSecond = (events: readonly number[]) => (events.filter((t) => t > since).length * 1000) / METRICS_WINDOW_MS;
    return {
      firstResultMs: this.firstResultMs,
      resultsPerSecond: perSecond(this.results),
      boxUpdatesPerSecond: perSecond(this.boxUpdates),
      droppedFrames: this.dropped,
      processedFrames: this.processed,
    };
  }

  private see(timestampMs: number): void {
    if (timestampMs > this.latestMs) this.latestMs = timestampMs;
    const since = this.latestMs - METRICS_WINDOW_MS;
    // Keep only the rolling window, so memory stays bounded.
    if (this.results.length > 0 && (this.results[0] ?? 0) <= since) this.results = this.results.filter((t) => t > since);
    if (this.boxUpdates.length > 0 && (this.boxUpdates[0] ?? 0) <= since) this.boxUpdates = this.boxUpdates.filter((t) => t > since);
  }
}
