// Local Expo module: ML Kit face detection on an RGBA frame (contracts/face-detector-module.md).
// It has no business rules: an RGBA buffer in, face boxes out. Frame bytes are never kept, written
// or logged (FR-021).
import { requireNativeModule } from 'expo';

export interface FaceDetectorOptions {
  readonly performanceMode: 'fast' | 'accurate';
  /** Minimum face width as a ratio of the image width (0.1, FR-012). */
  readonly minFaceSize: number;
}

export interface FaceBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface NativeFaceDetector {
  detectFaces(rgba: Uint8Array, width: number, height: number, options: FaceDetectorOptions): Promise<FaceBox[]>;
}

let native: NativeFaceDetector | undefined;

function nativeModule(): NativeFaceDetector {
  native ??= requireNativeModule<NativeFaceDetector>('FaceDetector');
  return native;
}

/** Faces in an RGBA8 image (length width*height*4), in detector order, integer pixel coordinates. */
export async function detectFaces(rgba: Uint8Array, width: number, height: number, options: FaceDetectorOptions): Promise<FaceBox[]> {
  if (rgba.length !== width * height * 4) {
    throw new Error(`detectFaces: expected ${width * height * 4} RGBA bytes for ${width}x${height}, got ${rgba.length}`);
  }
  const boxes = await nativeModule().detectFaces(rgba, width, height, { performanceMode: options.performanceMode, minFaceSize: options.minFaceSize });
  return boxes.map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
}
