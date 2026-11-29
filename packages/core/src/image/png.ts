// PNG decoding to RGBA8 with fast-png (pure JS, the same code path in Jest and on both platforms;
// research §4).
import { convertIndexedToRgb, decode } from 'fast-png';

import type { RgbaImage } from './rgba.ts';

export class PngDecodeError extends Error {
  readonly code = 'decode-failed' as const;
  constructor(message: string) {
    super(message);
    this.name = 'PngDecodeError';
  }
}

/** Decodes a PNG file (any colour type, 8 or 16 bit) to RGBA8. */
export function decodePngToRgba(bytes: Uint8Array): RgbaImage {
  let png;
  try {
    png = decode(bytes);
  } catch (error) {
    throw new PngDecodeError(`PNG decode failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const { width, height } = png;
  const pixels = width * height;
  let source: ArrayLike<number> = png.data;
  let channels = png.channels;
  let shift = png.depth === 16 ? 8 : 0;
  if (png.palette) {
    const rgb = convertIndexedToRgb(png);
    source = rgb;
    channels = rgb.length / pixels;
    shift = 0;
  } else if (png.depth !== 8 && png.depth !== 16) {
    throw new PngDecodeError(`unsupported PNG bit depth ${png.depth} without a palette`);
  }
  if (source.length !== pixels * channels) {
    throw new PngDecodeError(`PNG data length ${source.length} does not match ${width}x${height}x${channels}`);
  }
  const out = new Uint8Array(pixels * 4);
  for (let p = 0; p < pixels; p++) {
    const i = p * channels;
    const o = p * 4;
    const at = (k: number) => (source[i + k] ?? 0) >> shift;
    switch (channels) {
      case 1: {
        const g = at(0);
        out[o] = g;
        out[o + 1] = g;
        out[o + 2] = g;
        out[o + 3] = 255;
        break;
      }
      case 2: {
        const g = at(0);
        out[o] = g;
        out[o + 1] = g;
        out[o + 2] = g;
        out[o + 3] = at(1);
        break;
      }
      case 3:
        out[o] = at(0);
        out[o + 1] = at(1);
        out[o + 2] = at(2);
        out[o + 3] = 255;
        break;
      case 4:
        out[o] = at(0);
        out[o + 1] = at(1);
        out[o + 2] = at(2);
        out[o + 3] = at(3);
        break;
      default:
        throw new PngDecodeError(`unsupported PNG channel count ${channels}`);
    }
  }
  return { width, height, data: out };
}
