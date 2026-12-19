// Jest mock of the local share-image module (contracts/share-image-module.md § Jest mock). Pure
// TypeScript: measureText returns 0.55 × size × length (italic and semibold 5 % wider);
// composeShareImage validates like the wrapper, records the composition and writes one small marker
// file to 004's fake file system, so app tests see exactly one share file.
import type { ShareComposition } from '@facebreak/core';

import { FAKE_CACHE_ROOT, fakeFs } from '../../src/adapters/still/fake-file-system';
import type { ComposedImage, MeasureItem, ShareImageErrorCode } from './index';
import { ShareImageError, validateShareInput } from './index';

export type { ComposedImage, MeasureItem, ShareImageErrorCode };
export { ShareImageError, validateShareInput };

/** The marker written for each composed image. */
export const MARKER_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

export interface ComposedRecord {
  readonly composition: ShareComposition;
  readonly destPath: string;
  readonly frameRgba: Uint8Array | undefined;
}

/** Every composition drawn, in order. */
export const composed: ComposedRecord[] = [];

export function fakeWidth(item: MeasureItem, sizePx: number): number {
  const factor = (item.italic ? 1.05 : 1) * (item.weight === 'semibold' ? 1.05 : 1);
  return 0.55 * sizePx * Array.from(item.text).length * factor;
}

export const measureText = jest.fn((items: readonly MeasureItem[], sizePx: number): number[] => items.map((item) => fakeWidth(item, sizePx)));

export const composeShareImage = jest.fn((composition: ShareComposition, destPath: string, frameRgba?: Uint8Array): Promise<ComposedImage> => {
  try {
    validateShareInput(composition, destPath, FAKE_CACHE_ROOT, frameRgba);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
  composed.push({ composition, destPath, frameRgba });
  fakeFs.files.set(destPath, MARKER_BYTES);
  return Promise.resolve({ width: composition.width, height: composition.height, bytes: MARKER_BYTES.length });
});

/** Clears the records and the call history. */
export function resetShareImageMock(): void {
  composed.length = 0;
  measureText.mockClear();
  composeShareImage.mockClear();
}
