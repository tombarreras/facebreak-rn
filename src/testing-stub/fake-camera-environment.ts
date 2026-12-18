// Production replacement for src/testing/fake-camera-environment.ts (metro.config.js, 001 research
// A-34). Same exports; nothing is injected: the real permission and cameras are always used.
import type { CameraSet } from '@facebreak/core';

import type { PermissionAdapter } from '../adapters/camera/permissions';
import type { LiveLaunchOptions } from '../adapters/launch-args';

/** Not the test-only marker: production bundles must never contain it. */
export const FAKE_CAMERA_ENV_KIND = 'camera-environment-stub';

export interface CameraEnvironment {
  readonly kind: string;
  readonly permissions: PermissionAdapter;
  detectCameras(): Promise<CameraSet>;
}

export function createFakePermission(..._args: unknown[]): PermissionAdapter {
  throw new Error('The fake camera permission is not available in production builds.');
}

export function createCameraEnvironment(_options: LiveLaunchOptions, real: CameraEnvironment): CameraEnvironment {
  return real;
}
