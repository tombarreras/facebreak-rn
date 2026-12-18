// 004 T066: the UI-thread pinch step equals the core's pinchStep exactly (research §5).
import { MAX_ZOOM, MIN_ZOOM, pinchStep } from '@facebreak/core';

import { pinchStepWorklet } from './pinch-worklet';

const ZOOMS = [MIN_ZOOM, 0.1000001, 0.25, 0.5, 1, 1.7, 3, 9.99, MAX_ZOOM, Number.NaN, Number.POSITIVE_INFINITY];
const RATIOS = [0, 0.5, 0.9, 0.999, 1, 1.001, 1.1, 2, 10, 1000, Number.NaN, -3];

describe('pinchStepWorklet', () => {
  it.each(ZOOMS.flatMap((zoom) => RATIOS.map((ratio) => [zoom, ratio] as const)))('zoom %p, ratio %p equals core pinchStep', (zoom, ratio) => {
    expect(Object.is(pinchStepWorklet(zoom, ratio), pinchStep(zoom, ratio))).toBe(true);
  });

  it('clamps at both ends', () => {
    expect(pinchStepWorklet(MIN_ZOOM, 0)).toBe(MIN_ZOOM);
    expect(pinchStepWorklet(MAX_ZOOM, 1000)).toBe(MAX_ZOOM);
  });
});
