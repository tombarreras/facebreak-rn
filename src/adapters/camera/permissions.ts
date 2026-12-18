// Camera permission adapter (002 research §7, A-6): VisionCamera's status and request, and the app's
// page in the system settings (FR-004). The mapping to the screen's status is the core's mapPermission.
import type { PermissionAnswer, PermissionStatus, PlatformPermission } from '@facebreak/core';
import { mapPermission } from '@facebreak/core';
import { Linking } from 'react-native';
import { VisionCamera } from 'react-native-vision-camera';

export interface PermissionAdapter {
  /** The platform's current status. */
  status(): PlatformPermission;
  /** Shows the system prompt; resolves true when granted. */
  request(): Promise<boolean>;
  /** Opens this app's page in the system settings. */
  openSettings(): Promise<void>;
  /** The user already refused once before this screen started (an injected `denied` state, A-19). */
  readonly previouslyRefused?: boolean;
}

export const visionCameraPermissions: PermissionAdapter = {
  status: () => VisionCamera.cameraPermissionStatus,
  request: () => VisionCamera.requestCameraPermission(),
  openSettings: () => Linking.openSettings(),
};

/** The screen's permission status from an adapter and what was asked this session. */
export function permissionStatus(adapter: PermissionAdapter, askedThisSession: boolean, lastAnswer: PermissionAnswer): PermissionStatus {
  return mapPermission(adapter.status(), askedThisSession, lastAnswer);
}
