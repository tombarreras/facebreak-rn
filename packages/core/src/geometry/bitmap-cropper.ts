// Port of the native BitmapCropper: crop to the expanded face box. Like
// Bitmap.createBitmap(bitmap, x, y, w, h), an out-of-bounds or empty rectangle fails, and the
// native code then falls back to a copy of the whole image.
import type { RgbaImage } from '../image/rgba.ts';
import { assertRgba } from '../image/rgba.ts';
import type { CropMode } from '../models/model-names.ts';
import type { Rect } from './face-box-expander.ts';
import { expandedBoundingBox, rectHeight, rectWidth } from './face-box-expander.ts';

/** True when Bitmap.createBitmap would accept this rectangle. */
export function isValidCrop(image: { readonly width: number; readonly height: number }, r: Rect): boolean {
  const w = rectWidth(r);
  const h = rectHeight(r);
  return w > 0 && h > 0 && r.left >= 0 && r.top >= 0 && r.left + w <= image.width && r.top + h <= image.height;
}

export function cropRgba(image: RgbaImage, r: Rect): RgbaImage {
  assertRgba(image);
  if (!isValidCrop(image, r)) return { width: image.width, height: image.height, data: image.data.slice() };
  const w = rectWidth(r);
  const h = rectHeight(r);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const start = ((r.top + y) * image.width + r.left) * 4;
    out.set(image.data.subarray(start, start + w * 4), y * w * 4);
  }
  return { width: w, height: h, data: out };
}

/** BitmapCropper.cropBitmap: expand the face box for the crop mode, then crop. */
export function cropFace(image: RgbaImage, faceBox: Rect, mode: CropMode): RgbaImage {
  return cropRgba(image, expandedBoundingBox(faceBox, image.width, image.height, mode));
}
