// The cold-start sweep (004 FR-022, US5 AC3; 005 FR-026): once per process, before any route renders,
// the still screen's working copies, the picker's copies and the share images from an earlier
// process are deleted.
import { clearShareCache } from '../adapters/share/share-files';
import { sweepStillCache } from '../adapters/still/still-files';

let swept = false;

/** The app caches swept at cold start: still/ and ImagePicker/ (004), share/ (005). */
export function sweepAppCaches(): void {
  try {
    sweepStillCache();
  } finally {
    clearShareCache();
  }
}

/** Runs `sweep` once per process; a failure is ignored so the app always starts. */
export function sweepOnColdStart(sweep: () => void = sweepAppCaches): void {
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
