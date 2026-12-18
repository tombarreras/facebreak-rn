// The expo-image-picker adapter (004 contracts/image-source.md § Production adapter; tasks T015).
import * as ImagePicker from 'expo-image-picker';

import type { PermissionAdapter } from '../camera/permissions';
import { createPickerImageSource, PICKER_OPTIONS } from './picker-image-source';

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  getMediaLibraryPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  getCameraPermissionsAsync: jest.fn(),
}));

const picker = jest.mocked(ImagePicker);
const granted: PermissionAdapter = { status: () => 'authorized', request: () => Promise.resolve(true), openSettings: () => Promise.resolve() };
const denied: PermissionAdapter = { ...granted, status: () => 'denied' };
const library = { kind: 'library', saveToLibrary: false } as const;
const camera = { kind: 'camera', saveToLibrary: false } as const;
const picked = (uri: string) => ({ canceled: false, assets: [{ uri, width: 1, height: 1 }] }) as unknown as ImagePicker.ImagePickerResult;

describe('createPickerImageSource', () => {
  beforeEach(() => jest.clearAllMocks());

  it('library: launchImageLibraryAsync with exactly the contract options', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue(picked('file:///cache/ImagePicker/a.jpg'));
    await expect(createPickerImageSource(granted).acquire(library)).resolves.toEqual({ type: 'image', uri: 'file:///cache/ImagePicker/a.jpg', origin: 'library' });
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith({ mediaTypes: ['images'], allowsMultipleSelection: false, allowsEditing: false, quality: 1, exif: false, base64: false });
    expect(PICKER_OPTIONS).toEqual({ mediaTypes: ['images'], allowsMultipleSelection: false, allowsEditing: false, quality: 1, exif: false, base64: false });
  });

  it('camera: launchCameraAsync with the same options', async () => {
    picker.launchCameraAsync.mockResolvedValue(picked('file:///cache/ImagePicker/b.jpg'));
    await expect(createPickerImageSource(granted).acquire(camera)).resolves.toEqual({ type: 'image', uri: 'file:///cache/ImagePicker/b.jpg', origin: 'camera' });
    expect(picker.launchCameraAsync).toHaveBeenCalledWith(PICKER_OPTIONS);
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('canceled → cancel', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    await expect(createPickerImageSource(granted).acquire(library)).resolves.toEqual({ type: 'cancel' });
  });

  it('a thrown error → error failed; acquire never rejects', async () => {
    picker.launchImageLibraryAsync.mockRejectedValue(new Error('boom'));
    await expect(createPickerImageSource(granted).acquire(library)).resolves.toEqual({ type: 'error', reason: 'failed', message: 'boom' });
  });

  it('camera unavailable → error unavailable', async () => {
    picker.launchCameraAsync.mockRejectedValue(Object.assign(new Error("Failed to resolve activity to handle the intent of type 'image'"), { code: 'ERR_MISSING_ACTIVITY_TO_HANDLE_INTENT' }));
    await expect(createPickerImageSource(granted).acquire(camera)).resolves.toMatchObject({ type: 'error', reason: 'unavailable' });
  });

  it('missing camera permission → error permission, without opening the capture UI', async () => {
    await expect(createPickerImageSource(denied).acquire(camera)).resolves.toMatchObject({ type: 'error', reason: 'permission' });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    picker.launchCameraAsync.mockRejectedValue(Object.assign(new Error('Missing camera or camera roll permission'), { code: 'ERR_MISSING_CAMERA_PERMISSION' }));
    await expect(createPickerImageSource(granted).acquire(camera)).resolves.toMatchObject({ type: 'error', reason: 'permission' });
  });

  it('never asks for photo-library permission (FR-002)', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue(picked('file:///x.jpg'));
    picker.launchCameraAsync.mockResolvedValue(picked('file:///y.jpg'));
    await createPickerImageSource(granted).acquire(library);
    await createPickerImageSource(granted).acquire(camera);
    expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(picker.getMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });
});
