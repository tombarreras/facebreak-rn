// The cameras present, from VisionCamera's device factory (research §7, A-15).
import type { CameraSet } from '@facebreak/core';
import { cameraSetFromPositions } from '@facebreak/core';
import { VisionCamera } from 'react-native-vision-camera';

/** The parts of VisionCamera's CameraDeviceFactory this adapter reads. */
export interface DeviceFactoryLike {
  readonly cameraDevices: readonly { readonly position: string }[];
}

/** The camera set of this device. */
export async function detectCameraSet(createFactory: () => Promise<DeviceFactoryLike> = () => VisionCamera.createDeviceFactory()): Promise<CameraSet> {
  const factory = await createFactory();
  return cameraSetFromPositions(factory.cameraDevices.map((d) => d.position));
}

/** Alias kept for the plan's name (tasks T078). */
export const createDeviceFactory = detectCameraSet;
