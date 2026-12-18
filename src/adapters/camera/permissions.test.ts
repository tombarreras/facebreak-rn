import { Linking } from 'react-native';
import { VisionCamera } from 'react-native-vision-camera';

import { permissionStatus, visionCameraPermissions } from './permissions';

jest.mock('react-native-vision-camera', () => ({
  VisionCamera: { cameraPermissionStatus: 'not-determined', requestCameraPermission: jest.fn(() => Promise.resolve(false)) },
}));

const camera = VisionCamera as unknown as { cameraPermissionStatus: string; requestCameraPermission: jest.Mock };

describe('visionCameraPermissions', () => {
  it('reads the status and requests through VisionCamera', async () => {
    camera.cameraPermissionStatus = 'authorized';
    expect(visionCameraPermissions.status()).toBe('authorized');
    await expect(visionCameraPermissions.request()).resolves.toBe(false);
    expect(camera.requestCameraPermission).toHaveBeenCalledTimes(1);
  });

  it('opens the app settings with Linking.openSettings (FR-004)', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await visionCameraPermissions.openSettings();
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('permissionStatus (A-6)', () => {
  it.each([
    ['authorized', false, null, 'granted'],
    ['denied', false, null, 'permanently-denied'],
    ['restricted', false, null, 'permanently-denied'],
    ['not-determined', false, null, 'not-asked'],
    ['not-determined', true, 'refused', 'denied'],
  ] as const)('maps %s (asked %s, %s) to %s', (status, asked, answer, expected) => {
    camera.cameraPermissionStatus = status;
    expect(permissionStatus(visionCameraPermissions, asked, answer)).toBe(expected);
  });
});
