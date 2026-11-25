/// <reference types="node" />
// The test may read files with Node; the implementation may not (Principle II).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';
import { encode } from 'fast-png';

import { decodePngToRgba, PngDecodeError } from './png.ts';
import { sha256Hex } from './rgba.ts';

const synthetic = join(__dirname, '..', '..', '..', '..', 'fixtures', 'synthetic');

describe('decodePngToRgba', () => {
  it('decodes a committed synthetic PNG to RGBA8 of the right length and a known SHA-256', () => {
    const image = decodePngToRgba(readFileSync(join(synthetic, 'gradient.png')));
    expect(image.width).toBe(64);
    expect(image.height).toBe(64);
    expect(image.data).toBeInstanceOf(Uint8Array);
    expect(image.data.length).toBe(64 * 64 * 4);
    expect(sha256Hex(image.data)).toBe('e50c65661a94426618438cf9bd778fcafc1f35c32938d8c1bdd935e6422a04f7');
    // Top-left pixel of the gradient: r = 0, g = 0, b = 128, opaque.
    expect([...image.data.slice(0, 4)]).toEqual([0, 0, 128, 255]);
  });

  it('expands a grey PNG to RGBA', () => {
    const png = encode({ width: 2, height: 1, data: new Uint8Array([10, 200]), depth: 8, channels: 1 });
    expect([...decodePngToRgba(png).data]).toEqual([10, 10, 10, 255, 200, 200, 200, 255]);
  });

  it('expands a grey+alpha PNG to RGBA', () => {
    const png = encode({ width: 1, height: 1, data: new Uint8Array([7, 99]), depth: 8, channels: 2 });
    expect([...decodePngToRgba(png).data]).toEqual([7, 7, 7, 99]);
  });

  it('expands an RGB PNG to RGBA', () => {
    const png = encode({ width: 2, height: 1, data: new Uint8Array([1, 2, 3, 4, 5, 6]), depth: 8, channels: 3 });
    expect([...decodePngToRgba(png).data]).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
  });

  it('reduces a 16-bit PNG to 8 bits per channel', () => {
    const png = encode({ width: 1, height: 1, data: new Uint16Array([0xff00, 0x1234, 0x00ff]), depth: 16, channels: 3 });
    expect([...decodePngToRgba(png).data]).toEqual([0xff, 0x12, 0x00, 255]);
  });

  it('throws a decode-failed error for a corrupt file', () => {
    const bytes = readFileSync(join(synthetic, 'gradient.png'));
    const corrupt = Uint8Array.from(bytes.subarray(0, 60));
    expect(() => decodePngToRgba(corrupt)).toThrow(PngDecodeError);
    try {
      decodePngToRgba(new Uint8Array([1, 2, 3, 4]));
      throw new Error('expected a throw');
    } catch (error) {
      expect((error as PngDecodeError).code).toBe('decode-failed');
    }
  });
});
