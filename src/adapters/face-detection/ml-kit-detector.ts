// Face detection on still images with ML Kit (research §5.7), using the native app's options:
// minFaceSize 0.1, no landmarks, contours or classification, accurate mode for stills.
import type { Rect } from '@facebreak/core';
import FaceDetection from '@react-native-ml-kit/face-detection';

export const DETECTOR_OPTIONS = {
  performanceMode: 'accurate',
  landmarkMode: 'none',
  contourMode: 'none',
  classificationMode: 'none',
  minFaceSize: 0.1,
} as const;

/** The bounding box of the largest face in the image at `imageUri`, or null when there is none. */
export async function detectLargestFace(imageUri: string): Promise<Rect | null> {
  const faces = await FaceDetection.detect(imageUri, { ...DETECTOR_OPTIONS });
  let best: Rect | null = null;
  let bestArea = -1;
  for (const face of faces) {
    const { left, top, width, height } = face.frame;
    const area = width * height;
    if (area > bestArea) {
      bestArea = area;
      // Same integer rectangle as android.graphics.Rect from ML Kit's bounding box.
      best = { left: Math.round(left), top: Math.round(top), right: Math.round(left + width), bottom: Math.round(top + height) };
    }
  }
  return best;
}
