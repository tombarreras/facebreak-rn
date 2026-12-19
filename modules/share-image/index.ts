// Local Expo module: measure text and draw a share composition to a JPEG (005
// contracts/share-image-module.md). No business rules (Principle II): the composition comes from the
// core (composeShare) and is drawn in order. Image bytes are never logged, sent or written anywhere
// but destPath, in the app cache's share folder; no EXIF/GPS/XMP is written (FR-017, FR-025, FR-027).
import type { ShareComposition } from '@facebreak/core';
import { isShareCacheUri, SHARE_MAX_SIDE } from '@facebreak/core';
import { requireNativeModule } from 'expo';
import { Paths } from 'expo-file-system';

export interface MeasureItem {
  readonly text: string;
  readonly weight: 'regular' | 'semibold';
  readonly italic: boolean;
}

export interface ComposedImage {
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
}

export type ShareImageErrorCode = 'ERR_SHARE_INPUT' | 'ERR_SHARE_DECODE' | 'ERR_SHARE_RENDER' | 'ERR_SHARE_WRITE';

export class ShareImageError extends Error {
  readonly code: ShareImageErrorCode;
  constructor(code: ShareImageErrorCode, message: string) {
    super(message);
    this.name = 'ShareImageError';
    this.code = code;
  }
}

interface NativeShareImage {
  /** items: a JSON array of MeasureItem. Synchronous. */
  measureText(itemsJson: string, sizePx: number): number[];
  /** composition: JSON; frameRgba: empty for a working-copy photo. */
  composeShareImage(compositionJson: string, destPath: string, frameRgba: Uint8Array): Promise<{ width: number; height: number; bytes: number }>;
}

let native: NativeShareImage | undefined;

function nativeModule(): NativeShareImage {
  native ??= requireNativeModule<NativeShareImage>('ShareImage');
  return native;
}

const validSide = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= SHARE_MAX_SIDE;

/** Validates a composition and its inputs as the native module would; throws ERR_SHARE_INPUT. */
export function validateShareInput(composition: ShareComposition, destPath: string, cacheRoot: string, frameRgba?: Uint8Array): void {
  if (!validSide(composition.width) || !validSide(composition.height)) {
    throw new ShareImageError('ERR_SHARE_INPUT', `Size ${composition.width}x${composition.height} is outside 1..${SHARE_MAX_SIDE}`);
  }
  if (!isShareCacheUri(destPath, cacheRoot)) throw new ShareImageError('ERR_SHARE_INPUT', 'The destination is outside the share cache');
  const photo = composition.photo;
  if (photo.kind === 'frame') {
    if (!frameRgba) throw new ShareImageError('ERR_SHARE_INPUT', 'A frame photo needs its RGBA bytes');
    if (!validSide(photo.width) || !validSide(photo.height) || frameRgba.length !== photo.width * photo.height * 4) {
      throw new ShareImageError('ERR_SHARE_INPUT', `Expected ${photo.width}x${photo.height} RGBA bytes, got ${frameRgba.length}`);
    }
  }
}

/** The composition as the native module reads it: the drawn fields only. */
export function compositionJson(composition: ShareComposition): string {
  return JSON.stringify({
    width: composition.width,
    height: composition.height,
    background: composition.background,
    photo: composition.photo,
    box: composition.box,
    bands: composition.bands,
    texts: composition.texts.map(({ text, x, baseline, size, color, weight, italic, align, shadow }) => ({ text, x, baseline, size, color, weight, italic, align, shadow })),
    quality: composition.quality,
  });
}

/** Advance widths in px at `sizePx`, one per item, in order (Paint.measureText / CoreText). */
export function measureText(items: readonly MeasureItem[], sizePx: number): number[] {
  if (!(sizePx > 0) || !Number.isFinite(sizePx)) throw new ShareImageError('ERR_SHARE_INPUT', `Invalid text size ${sizePx}`);
  if (items.length === 0) return [];
  const widths = nativeModule().measureText(JSON.stringify(items.map(({ text, weight, italic }) => ({ text, weight, italic }))), sizePx);
  if (!Array.isArray(widths) || widths.length !== items.length || !widths.every((w) => typeof w === 'number' && Number.isFinite(w))) {
    throw new ShareImageError('ERR_SHARE_RENDER', 'measureText returned an unexpected result');
  }
  return widths;
}

/**
 * Draws `composition` and writes a JPEG (quality 100, no metadata) to `destPath`, a file:// URI in
 * Paths.cache/share, via `<destPath>.part` and a rename. `frameRgba` is required for a frame photo.
 */
export async function composeShareImage(composition: ShareComposition, destPath: string, frameRgba?: Uint8Array): Promise<ComposedImage> {
  validateShareInput(composition, destPath, Paths.cache.uri, frameRgba);
  const bytes = composition.photo.kind === 'frame' && frameRgba ? frameRgba : new Uint8Array(0);
  const result = await nativeModule().composeShareImage(compositionJson(composition), destPath, bytes);
  if (result.width !== composition.width || result.height !== composition.height) {
    throw new ShareImageError('ERR_SHARE_RENDER', `Drew ${result.width}x${result.height}, expected ${composition.width}x${composition.height}`);
  }
  return { width: result.width, height: result.height, bytes: result.bytes };
}
