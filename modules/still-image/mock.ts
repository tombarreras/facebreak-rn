// Jest mock of the local still-image module (contracts/still-image-module.md § Jest mock). Pure
// TypeScript over a fake file system: prepareImage decodes a PNG with decodePngToRgba, applies the
// orientation table keyed by file name, caps the size, composites onto the fill and "writes" the
// result; renderViewport renders the plan with the core's reference renderer, so app tests exercise
// the real plan maths.
import type { RgbaImage } from '@facebreak/core';
import { decodePngToRgba, renderReference } from '@facebreak/core';

import type { PreparedImage, PrepareOptions, ViewportPlan } from './index';
import { MAX_FRAME_SIDE } from './index';
import { orientRgba } from './orientation-table';

export type { PreparedImage, PrepareOptions, ViewportPlan };
export { MAX_FRAME_SIDE };

class CodedError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** Source files by URI (tests put PNG bytes here). */
export const fakeFiles = new Map<string, Uint8Array>();
/** EXIF orientation by file name (the last path segment). */
export const fakeOrientations = new Map<string, number>();
/** Working copies "written" by prepareImage, decoded, by destination path. */
export const writtenImages = new Map<string, RgbaImage>();
const handles = new Map<number, RgbaImage>();
let nextHandle = 1;

function parseFill(fill: string): [number, number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(fill);
  if (!m) return [68, 68, 68, 255];
  return [parseInt(m[1] ?? '44', 16), parseInt(m[2] ?? '44', 16), parseInt(m[3] ?? '44', 16), 255];
}

/** Nearest-neighbour downscale so the longest side is ≤ maxSide; never upscales. */
function cap(image: RgbaImage, maxSide: number): RgbaImage {
  const k = Math.min(1, maxSide / Math.max(image.width, image.height));
  if (k >= 1) return image;
  const w = Math.max(1, Math.round(image.width * k));
  const h = Math.max(1, Math.round(image.height * k));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / w));
      const sy = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / h));
      out.set(image.data.subarray((sy * image.width + sx) * 4, (sy * image.width + sx) * 4 + 4), (y * w + x) * 4);
    }
  return { width: w, height: h, data: out };
}

function composite(image: RgbaImage, fill: [number, number, number, number]): RgbaImage {
  const out = new Uint8Array(image.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = (image.data[i + 3] ?? 255) / 255;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round((image.data[i + c] ?? 0) * a + fill[c]! * (1 - a));
    out[i + 3] = 255;
  }
  return { width: image.width, height: image.height, data: out };
}

/** Runs a synchronous body as a promise: a throw becomes a rejection, as the native module does. */
function settle<T>(body: () => T): Promise<T> {
  try {
    return Promise.resolve(body());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

export const prepareImage = jest.fn((sourceUri: string, destPath: string, options: PrepareOptions): Promise<PreparedImage> =>
  settle(() => {
    const bytes = fakeFiles.get(sourceUri);
    if (!bytes || bytes.length === 0) throw new CodedError('ERR_IMAGE_DECODE', `cannot decode ${sourceUri}`);
    let decoded: RgbaImage;
    try {
      decoded = decodePngToRgba(bytes);
    } catch {
      throw new CodedError('ERR_IMAGE_DECODE', `cannot decode ${sourceUri}`);
    }
    const name = sourceUri.split('/').pop() ?? '';
    const upright = cap(orientRgba(decoded, fakeOrientations.get(name) ?? 1), options.maxSide);
    const working = composite(upright, parseFill(options.fill));
    writtenImages.set(destPath, working);
    return { width: working.width, height: working.height };
  }),
);

export const openImage = jest.fn((path: string): Promise<number> =>
  settle(() => {
    const image = writtenImages.get(path);
    if (!image) throw new CodedError('ERR_IMAGE_DECODE', `cannot open ${path}`);
    const handle = nextHandle++;
    handles.set(handle, image);
    return handle;
  }),
);

export const renderViewport = jest.fn((handle: number, plan: ViewportPlan, fill: string): Promise<Uint8Array> =>
  settle(() => {
    const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_FRAME_SIDE;
    if (!valid(plan.frameWidth) || !valid(plan.frameHeight)) throw new Error(`renderViewport: frame ${plan.frameWidth}x${plan.frameHeight} is outside 1..${MAX_FRAME_SIDE}`);
    const image = handles.get(handle);
    if (!image) throw new CodedError('ERR_IMAGE_HANDLE', `unknown handle ${handle}`);
    return renderReference(image, plan, parseFill(fill)).data;
  }),
);

export const closeImage = jest.fn((handle: number): Promise<void> =>
  settle(() => {
    handles.delete(handle);
  }),
);

/** Open handles, for tests. */
export function openHandleCount(): number {
  return handles.size;
}

/** Clears every fake file, orientation, written image and handle, and the call records. */
export function resetStillImageMock(): void {
  fakeFiles.clear();
  fakeOrientations.clear();
  writtenImages.clear();
  handles.clear();
  nextHandle = 1;
  for (const fn of [prepareImage, openImage, renderViewport, closeImage]) fn.mockClear();
}
