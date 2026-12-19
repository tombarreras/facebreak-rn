// Production replacement for src/testing/still-test-controls.tsx (metro.config.js, 001 research
// A-34). Same exports; renders nothing.
import type { Size, StillView, Viewport } from '@facebreak/core';

import type { StillControlsProps } from '../ui/still/use-still-session';

/** Not the test-only marker: production bundles must never contain it. */
export const STILL_TEST_CONTROLS_KIND = 'still-test-controls-stub';

export const BOX_CENTRED_TOLERANCE = 0.15;

export function boxCentred(_view: Pick<StillView, 'box'>, _viewSize: Size | null): 'yes' | 'no' {
  return 'no';
}

export function presetFor(preset: Viewport, _image: Size | null, _view: Size | null): Viewport {
  return preset;
}

export function StillTestControls(_props: StillControlsProps) {
  return null;
}

export function StillCacheFiles() {
  return null;
}
