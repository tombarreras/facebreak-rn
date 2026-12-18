// Local Expo module: decode, orient, downscale and composite a still image, and render a planned
// viewport to RGBA (contracts/still-image-module.md). No business rules: the plan comes from the
// core (renderPlan). Image bytes are never logged, sent or written anywhere but destPath (FR-021).
import { requireNativeModule } from 'expo';

export interface PrepareOptions {
  /** Longest side of the working copy (4096). */
  readonly maxSide: number;
  /** Opaque fill under transparent pixels ('#444444'). */
  readonly fill: string;
  /** JPEG quality, 0-100 (95). */
  readonly quality: number;
}

export interface PreparedImage {
  readonly width: number;
  readonly height: number;
}

export interface PlanRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface ViewportPlan {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly source: PlanRect | null;
  readonly dest: PlanRect | null;
}

/** The largest frame side the module renders (STILL_FRAME_MAX_SIDE). */
export const MAX_FRAME_SIDE = 2048;

interface NativeStillImage {
  prepareImage(sourceUri: string, destPath: string, options: PrepareOptions): Promise<PreparedImage>;
  openImage(path: string): Promise<number>;
  /** rects: [] (all fill) or [sl, st, sr, sb, dl, dt, dr, db]. */
  renderViewport(handle: number, frameWidth: number, frameHeight: number, rects: number[], fill: string): Promise<Uint8Array | ArrayBuffer | number[]>;
  closeImage(handle: number): Promise<void>;
}

let native: NativeStillImage | undefined;

function nativeModule(): NativeStillImage {
  native ??= requireNativeModule<NativeStillImage>('StillImage');
  return native;
}

const validSide = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= MAX_FRAME_SIDE;

function toBytes(value: Uint8Array | ArrayBuffer | number[]): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return Uint8Array.from(value);
}

/** Decodes `sourceUri`, applies EXIF orientation (1-8), caps the longest side, composites onto `fill`, writes JPEG to `destPath`. */
export async function prepareImage(sourceUri: string, destPath: string, options: PrepareOptions): Promise<PreparedImage> {
  const { width, height } = await nativeModule().prepareImage(sourceUri, destPath, { maxSide: options.maxSide, fill: options.fill, quality: options.quality });
  return { width, height };
}

/** Decodes a prepared working copy once and keeps it in native memory. */
export function openImage(path: string): Promise<number> {
  return nativeModule().openImage(path);
}

/** RGBA8 bytes, length frameWidth × frameHeight × 4, opaque. */
export async function renderViewport(handle: number, plan: ViewportPlan, fill: string): Promise<Uint8Array> {
  if (!validSide(plan.frameWidth) || !validSide(plan.frameHeight)) {
    throw new Error(`renderViewport: frame ${plan.frameWidth}x${plan.frameHeight} is outside 1..${MAX_FRAME_SIDE}`);
  }
  const rects =
    plan.source && plan.dest
      ? [plan.source.left, plan.source.top, plan.source.right, plan.source.bottom, plan.dest.left, plan.dest.top, plan.dest.right, plan.dest.bottom]
      : [];
  const bytes = toBytes(await nativeModule().renderViewport(handle, plan.frameWidth, plan.frameHeight, rects, fill));
  const expected = plan.frameWidth * plan.frameHeight * 4;
  if (bytes.length !== expected) throw new Error(`renderViewport: expected ${expected} RGBA bytes, got ${bytes.length}`);
  return bytes;
}

/** Frees the decoded image. Idempotent; unknown handles are ignored. */
export async function closeImage(handle: number): Promise<void> {
  await nativeModule().closeImage(handle);
}
