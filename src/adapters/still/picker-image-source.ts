// The production image source (004 contracts/image-source.md § Production adapter): the system photo
// picker (Photo Picker / PHPicker) and the system capture UI through expo-image-picker. Both write
// only to the app's cache; nothing asks for photo-library access or writes to the library (FR-002,
// FR-003). The camera permission is read only through 002's PermissionAdapter.
import type { ImageRequest, ImageSource, ImageSourceResult } from '@facebreak/core';
import * as ImagePicker from 'expo-image-picker';

import type { PermissionAdapter } from '../camera/permissions';

/** Exactly the options of contracts/image-source.md: one image, as is, no EXIF or base64 copy. */
export const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsMultipleSelection: false,
  allowsEditing: false,
  quality: 1,
  exif: false,
  base64: false,
};

function errorResult(error: unknown): ImageSourceResult {
  const code = typeof (error as { code?: unknown })?.code === 'string' ? (error as { code: string }).code : '';
  const message = error instanceof Error ? error.message : String(error);
  if (/PERMISSION/i.test(code) || /permission/i.test(message)) return { type: 'error', reason: 'permission', message };
  if (/MISSING_ACTIVITY|CAMERA_UNAVAILABLE/i.test(code) || /camera.*(not available|unavailable)|simulator/i.test(message)) {
    return { type: 'error', reason: 'unavailable', message };
  }
  return { type: 'error', reason: 'failed', message };
}

export function createPickerImageSource(permissions: PermissionAdapter): ImageSource {
  return {
    async acquire(request: ImageRequest): Promise<ImageSourceResult> {
      try {
        if (request.kind === 'camera' && permissions.status() !== 'authorized') {
          return { type: 'error', reason: 'permission', message: 'Camera permission is not granted' };
        }
        const result = request.kind === 'camera' ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS) : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
        if (result.canceled) return { type: 'cancel' };
        const uri = result.assets[0]?.uri;
        if (!uri) return { type: 'cancel' };
        return { type: 'image', uri, origin: request.kind };
      } catch (error) {
        return errorResult(error);
      }
    },
  };
}
