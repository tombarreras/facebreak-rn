// Binds the local face-detector module to the live pipeline's detectFaces port
// (contracts/face-detector-module.md). The native error message is never shown to the user: a
// rejection is a failed frame in the pipeline (Edge Cases).
//
// Detection runs on a smaller copy of the frame (research A-51): ML Kit took about 91 ms on a
// 360x480 frame on the reference device and about 33 ms on 240x320, which is what lets the box
// follow the face at least 10 times a second (SC-002). Classification still crops the full frame,
// so the crops keep the detail native had (A-12). Boxes are scaled back to the full frame.
import type { Frame, LiveSettings, Rect } from '@facebreak/core';
import { MIN_FACE_RATIO } from '@facebreak/core';

import { detectFaces } from '../../../modules/face-detector';

export type LiveDetector = (frame: Frame) => Promise<Rect[]>;

/** The longest side of the image handed to the detector (research A-51). */
export const DETECT_MAX_SIZE = 320;

export interface ScaledImage {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/**
 * Nearest-neighbour downscale of an RGBA frame so its longest side is at most `maxSize`, keeping the
 * aspect ratio. A frame that already fits is returned as is (no copy).
 */
export function downscaleRgba(frame: ScaledImage, maxSize: number): ScaledImage {
  const { width, height, data } = frame;
  const longest = Math.max(width, height);
  if (longest <= maxSize) return frame;
  const scale = maxSize / longest;
  const outWidth = Math.max(1, Math.round(width * scale));
  const outHeight = Math.max(1, Math.round(height * scale));
  const columns = new Int32Array(outWidth);
  for (let x = 0; x < outWidth; x += 1) columns[x] = Math.min(width - 1, Math.floor(((x + 0.5) * width) / outWidth));
  const out = new Uint8Array(outWidth * outHeight * 4);
  if (data.byteOffset % 4 === 0) {
    // One 32-bit copy per pixel (the byte loop is several times slower on Hermes, research A-48).
    const source = new Uint32Array(data.buffer, data.byteOffset, width * height);
    const target = new Uint32Array(out.buffer);
    for (let y = 0; y < outHeight; y += 1) {
      const base = Math.min(height - 1, Math.floor(((y + 0.5) * height) / outHeight)) * width;
      const row = y * outWidth;
      for (let x = 0; x < outWidth; x += 1) target[row + x] = source[base + (columns[x] ?? 0)] ?? 0;
    }
  } else {
    for (let y = 0; y < outHeight; y += 1) {
      const base = Math.min(height - 1, Math.floor(((y + 0.5) * height) / outHeight)) * width;
      for (let x = 0; x < outWidth; x += 1) {
        const from = (base + (columns[x] ?? 0)) * 4;
        out.set(data.subarray(from, from + 4), (y * outWidth + x) * 4);
      }
    }
  }
  return { data: out, width: outWidth, height: outHeight };
}

export function createLiveDetector(performanceMode: LiveSettings['performanceMode']): LiveDetector {
  return async (frame) => {
    const image = downscaleRgba(frame, DETECT_MAX_SIZE);
    const boxes = await detectFaces(image.data, image.width, image.height, { performanceMode, minFaceSize: MIN_FACE_RATIO });
    const sx = frame.width / image.width;
    const sy = frame.height / image.height;
    return boxes.map(({ left, top, right, bottom }) => ({ left: left * sx, top: top * sy, right: right * sx, bottom: bottom * sy }));
  };
}
