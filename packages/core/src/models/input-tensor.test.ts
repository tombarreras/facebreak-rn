/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { decodePngToRgba } from '../image/png.ts';
import { buildInputTensor, CHANNEL_LUT, INPUT_SIZE, inputSha256 } from './input-tensor.ts';

// Derived from the native app, not from this implementation: the native ModelInput.CHANNEL_LUT
// float arithmetic (NormalizeOp(0, 255) -> QuantizeOp(0, 0.003921569) -> CastOp(UINT8)) was
// transliterated to Java and run on the Android Studio JBR (Java float == Kotlin Float):
//   normalized = (float) value / 255.0f; quantized = normalized / 0.003921569f;
//   out = (int) clamp(quantized, 0f, 255f)
const NATIVE_LUT = [
  0, 1, 2, 3, 4, 5, 6, 6, 8, 9, 10, 11, 12, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 24, 25, 26, 27, 28, 29, 30, 32, 33,
  34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 64, 65,
  66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 96,
  97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122,
  123, 124, 125, 126, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149,
  150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175,
  176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191, 192, 192, 193, 194, 195, 196, 197, 198, 199, 200,
  201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226,
  227, 228, 229, 230, 231, 232, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 252,
  253, 254,
];

const synthetic = join(__dirname, '..', '..', '..', '..', 'fixtures', 'synthetic');

describe('CHANNEL_LUT', () => {
  it('has 256 entries equal to the native float32 preprocessing', () => {
    expect(NATIVE_LUT).toHaveLength(256);
    expect([...CHANNEL_LUT]).toEqual(NATIVE_LUT);
  });
});

describe('buildInputTensor', () => {
  it('drops alpha and gives 224*224*3 uint8 values', () => {
    const image = { width: 2, height: 2, data: new Uint8Array([10, 20, 30, 0, 10, 20, 30, 0, 10, 20, 30, 0, 10, 20, 30, 0]) };
    const tensor = buildInputTensor(image);
    expect(tensor).toBeInstanceOf(Uint8Array);
    expect(tensor.length).toBe(INPUT_SIZE * INPUT_SIZE * 3);
    expect([...tensor.slice(0, 6)]).toEqual([NATIVE_LUT[10], NATIVE_LUT[20], NATIVE_LUT[30], NATIVE_LUT[10], NATIVE_LUT[20], NATIVE_LUT[30]]);
  });

  it('applies the lookup table to every channel', () => {
    const data = new Uint8Array(4 * 256);
    for (let v = 0; v < 256; v++) data.set([v, v, v, 255], v * 4);
    const tensor = buildInputTensor({ width: 256, height: 1, data });
    // Row 0, column 0 samples source x = floor(0.5 * 256 / 224) = 0; column 223 samples x = 255.
    expect(tensor[0]).toBe(NATIVE_LUT[0]);
    expect(tensor[223 * 3]).toBe(NATIVE_LUT[255]);
  });

  it('gives a stable input hash for a synthetic fixture', () => {
    const image = decodePngToRgba(readFileSync(join(synthetic, 'gradient.png')));
    const first = inputSha256(buildInputTensor(image));
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(inputSha256(buildInputTensor(image))).toBe(first);
    // Pinned so an unintended change to resize or the lookup table is caught. 64 -> 224 hits Skia's
    // round-down at exact boundaries (see resize.ts), so this is the native-matching hash.
    expect(first).toBe('3e547f79b13c1b0e36a23281caa2dcca4ab631132c537f9168c3fb3e33083b1e');
  });
});
