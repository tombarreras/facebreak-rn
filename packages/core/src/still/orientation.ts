// EXIF orientation → the steps that make the image upright (research A-26; contracts/
// still-image-module.md § Behaviour per platform). Data, not code: StillImageModule.kt builds its
// Matrix from the same table (postScale(-1, 1) when flipX, then postRotate(rotate)), iOS gets the same
// result from ImageIO's kCGImageSourceCreateThumbnailWithTransform, and tests/golden/
// still-orientation.test.ts checks the table against sharp's EXIF-aware rotate().
import type { RgbaImage } from '../image/rgba.ts';

export interface OrientationTransform {
  /** Mirror left-right first. */
  readonly flipX: boolean;
  /** Then rotate clockwise, in degrees. */
  readonly rotate: 0 | 90 | 180 | 270;
}

export const ORIENTATION_TRANSFORMS: Readonly<Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, OrientationTransform>> = {
  1: { flipX: false, rotate: 0 },
  2: { flipX: true, rotate: 0 }, // mirror
  3: { flipX: false, rotate: 180 },
  4: { flipX: true, rotate: 180 }, // flip vertical
  5: { flipX: true, rotate: 270 }, // transpose
  6: { flipX: false, rotate: 90 },
  7: { flipX: true, rotate: 90 }, // transverse
  8: { flipX: false, rotate: 270 },
};

/** The transform for an EXIF orientation; anything outside 1-8 is treated as 1. */
export function orientationTransform(orientation: number): OrientationTransform {
  return ORIENTATION_TRANSFORMS[orientation as keyof typeof ORIENTATION_TRANSFORMS] ?? ORIENTATION_TRANSFORMS[1];
}

/** Applies an EXIF orientation to RGBA pixels (exact, no resampling). */
export function orientRgba(image: RgbaImage, orientation: number): RgbaImage {
  const { flipX, rotate } = orientationTransform(orientation);
  const { width: w, height: h, data } = image;
  const swap = rotate === 90 || rotate === 270;
  const ow = swap ? h : w;
  const oh = swap ? w : h;
  const out = new Uint8Array(ow * oh * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = flipX ? w - 1 - x : x;
      let nx: number;
      let ny: number;
      if (rotate === 0) [nx, ny] = [fx, y];
      else if (rotate === 90) [nx, ny] = [h - 1 - y, fx];
      else if (rotate === 180) [nx, ny] = [w - 1 - fx, h - 1 - y];
      else [nx, ny] = [y, w - 1 - fx];
      const si = (y * w + x) * 4;
      const di = (ny * ow + nx) * 4;
      out[di] = data[si] ?? 0;
      out[di + 1] = data[si + 1] ?? 0;
      out[di + 2] = data[si + 2] ?? 0;
      out[di + 3] = data[si + 3] ?? 0;
    }
  }
  return { width: ow, height: oh, data: out };
}
