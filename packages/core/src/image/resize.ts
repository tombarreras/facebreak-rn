// Nearest-neighbour resize matching Android's Bitmap.createScaledBitmap(filter = false) byte for byte
// (research §5.2, A-5).
//
// Skia doesn't sample at exactly floor((d + 0.5) * src / dst). It maps pixel centres through a
// float32 inverse scale, converts to fixed point, and nudges the result down by one fixed-point unit so
// exact boundaries round down. Rows and columns are computed differently:
//  - rows: each row's centre is mapped on its own and converted to 16.16 fixed point, minus 1;
//  - columns: the row start is converted to 32.32 fixed point minus 1/65536, then each column
//    steps by the 32.32 inverse scale.
// This was fitted to input tensors dumped from the native app (TFLite 2.7.0 and LiteRT 2.4.1 builds
// give identical inputs). It matches all 70 model-level golden fixtures, including the 512 and 64
// pixel sides where the naive formula is off by one at 16-21 of 32 boundary positions.
import type { RgbaImage } from './rgba.ts';
import { assertRgba } from './rgba.ts';

const f32 = Math.fround;
const FIXED16 = 65536;
const FIXED32 = 2 ** 32;

/** Skia's float32 inverse scale for mapping `dst` pixels back onto `src` pixels. */
function inverseScale(src: number, dst: number): number {
  return f32(1 / f32(dst / src));
}

const clamp = (i: number, src: number) => Math.min(src - 1, Math.max(0, i));

/** The source row sampled for destination row `d` when scaling `src` -> `dst` rows. */
export function nearestSourceRow(d: number, src: number, dst: number): number {
  const mapped = f32(f32(d + 0.5) * inverseScale(src, dst));
  return clamp((Math.trunc(mapped * FIXED16) - 1) >> 16, src);
}

/** Source columns sampled for each destination column when scaling `src` -> `dst` columns. */
export function nearestSourceColumns(src: number, dst: number): number[] {
  const inv = inverseScale(src, dst);
  const step = Math.trunc(inv * FIXED32);
  const start = Math.trunc(f32(0.5 * inv) * FIXED32) - FIXED16;
  // start + d * step stays below 2^53 for any realistic image size, so this is exact in doubles.
  return Array.from({ length: dst }, (_, d) => clamp(Math.floor((start + d * step) / FIXED32), src));
}

export function resizeNearest(image: RgbaImage, dstWidth: number, dstHeight: number): RgbaImage {
  assertRgba(image);
  if (!Number.isInteger(dstWidth) || !Number.isInteger(dstHeight) || dstWidth <= 0 || dstHeight <= 0) {
    throw new Error(`invalid target size ${dstWidth}x${dstHeight}`);
  }
  if (dstWidth === image.width && dstHeight === image.height) return { ...image, data: image.data.slice() };
  const xs = nearestSourceColumns(image.width, dstWidth);
  const out = new Uint8Array(dstWidth * dstHeight * 4);
  for (let y = 0; y < dstHeight; y++) {
    const rowStart = nearestSourceRow(y, image.height, dstHeight) * image.width;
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
