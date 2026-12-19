// The cold-start sweep (004 FR-022, US5 AC3): once per process, before any route renders, the still
// screen's working copies and the picker's copies from an earlier process are deleted.
import { sweepStillCache } from '../adapters/still/still-files';

let swept = false;

/** Runs `sweep` once per process; a failure is ignored so the app always starts. */
export function sweepOnColdStart(sweep: () => void = sweepStillCache): void {
  if (swept) return;
  swept = true;
  try {
    sweep();
  } catch {
    // Ignored: the next cold start tries again.
  }
}

/** Tests only. */
export function resetColdStartSweep(): void {
  swept = false;
}
