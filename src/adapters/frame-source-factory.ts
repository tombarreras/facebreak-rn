// The one place a FrameSource is created (contracts/frame-source.md). The fake source is refused
// in production before any of its code runs (FR-006); in production builds the import below also
// resolves to the throwing stub (metro.config.js). Lens-aware (002 T079): the camera source streams
// from that lens; the fake source carries it as its label.
import type { AppVariant, FrameSource, FrameSourceConfig, Lens } from '@facebreak/core';
import { assertFrameSourceAllowed } from '@facebreak/core';

import { FakeFrameSource } from '../testing/fake-frame-source';
import { CameraFrameSource } from './camera/camera-frame-source';

export function createFrameSource(config: FrameSourceConfig, variant: AppVariant, lens?: Lens): FrameSource {
  assertFrameSourceAllowed(config, variant);
  if (config.kind === 'fake') {
    return new FakeFrameSource({
      fixtureId: config.fixtureId,
      ...(config.fps !== undefined ? { fps: config.fps } : {}),
      ...(config.loop !== undefined ? { loop: config.loop } : {}),
      ...(lens !== undefined ? { lens } : {}),
    });
  }
  return new CameraFrameSource({ ...(config.fps !== undefined ? { fps: config.fps } : {}), ...(lens !== undefined ? { lens } : {}) });
}
