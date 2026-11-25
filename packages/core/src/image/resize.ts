// Nearest-neighbour resize matching Android's Bitmap.createScaledBitmap(filter = false)
// (research §5.2): Skia samples the source pixel under the centre of each destination pixel,
// i.e. sx = floor((dx + 0.5) * srcWidth / dstWidth). Whether this is byte-exact with Android is
// checked against the native input hashes (research A-5).
import type { RgbaImage } from './rgba.ts';
import { assertRgba } from './rgba.ts';

/** The source index sampled for destination index `d` when scaling `src` -> `dst` pixels. */
export function nearestSourceIndex(d: number, src: number, dst: number): number {
  return Math.min(src - 1, Math.floor(((d + 0.5) * src) / dst));
}

export function resizeNearest(image: RgbaImage, dstWidth: number, dstHeight: number): RgbaImage {
  assertRgba(image);
  if (!Number.isInteger(dstWidth) || !Number.isInteger(dstHeight) || dstWidth <= 0 || dstHeight <= 0) {
    throw new Error(`invalid target size ${dstWidth}x${dstHeight}`);
  }
  if (dstWidth === image.width && dstHeight === image.height) return { ...image, data: image.data.slice() };
  const xs = Array.from({ length: dstWidth }, (_, x) => nearestSourceIndex(x, image.width, dstWidth));
  const out = new Uint8Array(dstWidth * dstHeight * 4);
  for (let y = 0; y < dstHeight; y++) {
    const sy = nearestSourceIndex(y, image.height, dstHeight);
    const rowStart = sy * image.width;
    for (let x = 0; x < dstWidth; x++) {
      const s = (rowStart + (xs[x] ?? 0)) * 4;
      const o = (y * dstWidth + x) * 4;
      out[o] = image.data[s] ?? 0;
      out[o + 1] = image.data[s + 1] ?? 0;
      out[o + 2] = image.data[s + 2] ?? 0;
      out[o + 3] = image.data[s + 3] ?? 0;
    }
  }
  return { width: dstWidth, height: dstHeight, data: out };
}
