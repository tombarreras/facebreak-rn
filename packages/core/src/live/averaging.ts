// Sliding-window averaging per model and label (FR-017, FR-039; data-model.md AveragingWindow),
// ported from the native ClassificationTracker.merge. Like native, scores are summed and divided in
// float32 (Kotlin Float: `score += p; score /= history.size`), so live results equal native's for the
// same samples (003 research A-10).

interface Sample {
  readonly timestampMs: number;
  readonly score: number;
}

export class AveragingWindow {
  private readonly models = new Map<string, Map<string, Sample[]>>();

  /**
   * Adds one classification and returns the mean of each of its labels over the window. Samples
   * older than `nowMs − windowMs` are dropped for the merged labels only; labels not in `scores`
   * are not returned (FR-039: Emotions keeps only the current top two).
   */
  merge(model: string, scores: Readonly<Record<string, number>>, nowMs: number, windowMs: number): Record<string, number> {
    let labels = this.models.get(model);
    if (!labels) {
      labels = new Map();
      this.models.set(model, labels);
    }
    const oldest = nowMs - windowMs;
    const averaged: Record<string, number> = {};
    for (const [label, score] of Object.entries(scores)) {
      const kept = (labels.get(label) ?? []).filter((s) => s.timestampMs >= oldest);
      kept.push({ timestampMs: nowMs, score: Math.fround(score) });
      labels.set(label, kept);
      let sum = Math.fround(0);
      for (const sample of kept) sum = Math.fround(sum + sample.score);
      averaged[label] = Math.fround(sum / kept.length);
    }
    return averaged;
  }

  /** Removes every sample (SC-005). */
  clear(): void {
    this.models.clear();
  }

  /** Number of samples held, for tests. */
  get size(): number {
    let n = 0;
    for (const labels of this.models.values()) for (const samples of labels.values()) n += samples.length;
    return n;
  }
}
