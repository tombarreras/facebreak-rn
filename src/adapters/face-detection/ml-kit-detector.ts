// Face detection on still images with ML Kit (research §5.7), using the native app's options:
// minFaceSize 0.1, no landmarks, contours or classification, accurate mode for stills.
import type { Rect } from '@facebreak/core';
import { selectFace } from '@facebreak/core';
import FaceDetection from '@react-native-ml-kit/face-detection';

export const DETECTOR_OPTIONS = {
  performanceMode: 'accurate',
  landmarkMode: 'none',
  contourMode: 'none',
  classificationMode: 'none',
  minFaceSize: 0.1,
} as const;

/** Every face's bounding box in the image at `imageUri`, in detection order (009 FR-017). */
export async function detectFaces(imageUri: string): Promise<Rect[]> {
  const faces = await FaceDetection.detect(imageUri, { ...DETECTOR_OPTIONS });
  // Same integer rectangle as android.graphics.Rect from ML Kit's bounding box.
  return faces.map(({ frame: { left, top, width, height } }) => ({
    left: Math.round(left),
    top: Math.round(top),
    right: Math.round(left + width),
    bottom: Math.round(top + height),
  }));
}

/**
 * The face the live screen would classify in the `width` x `height` image at `imageUri` (002
 * FR-041: selectFace), or null when there is none.
 */
export async function detectSelectedFace(imageUri: string, width: number, height: number): Promise<Rect | null> {
  return selectFace(await detectFaces(imageUri), width, height);
}
