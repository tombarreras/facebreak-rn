// The one place a FrameSource is created (contracts/frame-source.md). The fake source is refused
// in production before any of its code runs (FR-006); in production builds the import below also
// resolves to the throwing stub (metro.config.js).
import type { AppVariant, FrameSource, FrameSourceConfig } from '@facebreak/core';
import { assertFrameSourceAllowed } from '@facebreak/core';

import { FakeFrameSource } from '../testing/fake-frame-source';
import { CameraFrameSource } from './camera/camera-frame-source';

export function createFrameSource(config: FrameSourceConfig, variant: AppVariant): FrameSource {
  assertFrameSourceAllowed(config, variant);
  if (config.kind === 'fake') {
    return new FakeFrameSource({
      fixtureId: config.fixtureId,
      ...(config.fps !== undefined ? { fps: config.fps } : {}),
      ...(config.loop !== undefined ? { loop: config.loop } : {}),
    });
  }
  return new CameraFrameSource(config.fps !== undefined ? { fps: config.fps } : {});
}
