// The [1, 224, 224, 3] uint8 model input, ported from the native ModelInput (research §5.2):
// ResizeOp(224, 224, NEAREST_NEIGHBOR) -> NormalizeOp(0, 255) -> QuantizeOp(0, 0.003921569) -> CastOp(UINT8),
// with the same float32 arithmetic.
import { resizeNearest } from '../image/resize.ts';
import type { RgbaImage } from '../image/rgba.ts';
import { sha256Hex } from '../image/rgba.ts';

export const INPUT_SIZE = 224;
const NORMALIZE_STDDEV = Math.fround(255);
const QUANTIZE_SCALE = Math.fround(0.003921569);

function channelValue(value: number): number {
  const normalized = Math.fround(Math.fround(value) / NORMALIZE_STDDEV);
  const quantized = Math.fround(normalized / QUANTIZE_SCALE);
  return Math.trunc(Math.min(255, Math.max(0, quantized))) & 0xff;
}

/** Channel value (0-255) -> model input byte. */
export const CHANNEL_LUT: Uint8Array = Uint8Array.from({ length: 256 }, (_, v) => channelValue(v));

/** Builds the 224*224*3 RGB uint8 input tensor (alpha dropped). */
export function buildInputTensor(image: RgbaImage, lut: Uint8Array = CHANNEL_LUT): Uint8Array {
  const scaled = resizeNearest(image, INPUT_SIZE, INPUT_SIZE);
  const out = new Uint8Array(INPUT_SIZE * INPUT_SIZE * 3);
  for (let p = 0, o = 0; p < scaled.data.length; p += 4, o += 3) {
    out[o] = lut[scaled.data[p] ?? 0] ?? 0;
    out[o + 1] = lut[scaled.data[p + 1] ?? 0] ?? 0;
    out[o + 2] = lut[scaled.data[p + 2] ?? 0] ?? 0;
  }
  return out;
}

/** SHA-256 of an input tensor, compared with the native recorder's (research §5.2). */
export function inputSha256(tensor: Uint8Array): string {
  return sha256Hex(tensor);
}
