// Injected camera permission and camera set for the test build (002 FR-040, research A-19;
// contracts/test-launch.md). Test-only: production builds replace this module with
// src/testing-stub/fake-camera-environment.ts, which returns the real adapters.
import type { CameraSet, PlatformPermission } from '@facebreak/core';

import type { PermissionAdapter } from '../adapters/camera/permissions';
import type { LiveLaunchOptions } from '../adapters/launch-args';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const FAKE_CAMERA_ENV_KIND = 'FACEBREAK_FAKE_CAMERA_ENV';

export interface CameraEnvironment {
  /** FAKE_CAMERA_ENV_KIND when anything is injected, else the real environment's kind. */
  readonly kind: string;
  readonly permissions: PermissionAdapter;
  detectCameras(): Promise<CameraSet>;
}

type InjectedState = Exclude<LiveLaunchOptions['cameraPermission'], 'real'>;

const PLATFORM: Readonly<Record<InjectedState, PlatformPermission>> = {
  'not-asked': 'not-determined',
  granted: 'authorized',
  // Soft-denied: the platform can still ask (Android reports not-determined again, A-6).
  denied: 'not-determined',
  'permanently-denied': 'denied',
};

/** A permission whose "system prompt" answers as `answer` says, with no OS dialog (A-19). */
export function createFakePermission(state: InjectedState, answer: LiveLaunchOptions['permissionAnswer']): PermissionAdapter {
  let status = PLATFORM[state];
  return {
    previouslyRefused: state === 'denied',
    status: () => status,
    request: () => {
      status = answer === 'grant' ? 'authorized' : answer === 'deny' ? 'not-determined' : 'denied';
      return Promise.resolve(answer === 'grant');
    },
    openSettings: () => Promise.resolve(),
  };
}

/** The environment for the live screen: the injected permission and cameras, or the real ones. */
export function createCameraEnvironment(options: LiveLaunchOptions, real: CameraEnvironment): CameraEnvironment {
  const injectedPermission = options.cameraPermission !== 'real';
  const injectedCameras = options.cameras !== 'real';
  if (!injectedPermission && !injectedCameras) return real;
  const cameras = options.cameras;
  return {
    kind: FAKE_CAMERA_ENV_KIND,
    permissions: options.cameraPermission === 'real' ? real.permissions : createFakePermission(options.cameraPermission, options.permissionAnswer),
    detectCameras: cameras === 'real' ? () => real.detectCameras() : () => Promise.resolve(cameras),
  };
}
