// The pinch step on the UI thread (004 research §5, A-6): a worklet copy of the core's
// `pinchStep(zoom, ratio)` = clampZoom(zoom * (1 + PINCH_DAMPING * (ratio - 1))), kept import-free
// so it can run as a worklet. pinch-worklet.test.ts pins it to the core function exactly.

/** Core MIN_ZOOM, MAX_ZOOM and PINCH_DAMPING (packages/core/src/still/viewport.ts). */
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 10;
const PINCH_DAMPING = 0.1;

export function pinchStepWorklet(zoom: number, ratio: number): number {
  'worklet';
  const next = zoom * (1 + PINCH_DAMPING * (ratio - 1));
  if (!Number.isFinite(next)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
}
