// Overlay geometry (data-model.md "Overlay geometry"; FR-008, FR-022 to FR-024; research A-9).
import type { Rect } from '../geometry/face-box-expander.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Maps a rectangle in frame pixels to view coordinates for a preview drawn with `cover` fit
 * (scaled to fill, centred, overflow cropped). Mirroring flips it horizontally. The result is
 * clipped to the view, or null when nothing of it is visible.
 */
export function frameRectToView(rect: Rect, frame: Size, view: Size, options: { readonly fit: 'cover'; readonly mirrored: boolean }): Rect | null {
  if (frame.width <= 0 || frame.height <= 0 || view.width <= 0 || view.height <= 0) return null;
  const scale = Math.max(view.width / frame.width, view.height / frame.height);
  const offsetX = (view.width - frame.width * scale) / 2;
  const offsetY = (view.height - frame.height * scale) / 2;
  let left = rect.left * scale + offsetX;
  let right = rect.right * scale + offsetX;
  if (options.mirrored) [left, right] = [view.width - right, view.width - left];
  const top = rect.top * scale + offsetY;
  const bottom = rect.bottom * scale + offsetY;
  const clipped = {
    left: Math.max(0, left),
    top: Math.max(0, top),
    right: Math.min(view.width, right),
    bottom: Math.min(view.height, bottom),
  };
  if (clipped.right <= clipped.left || clipped.bottom <= clipped.top) return null;
  return clipped;
}

export const RESULT_FONT_SIZE = 22;
export const RESULT_FONT_SIZE_SMALL = 18;

/** Result text size in dp: 22 × scale, or 18 × scale when 3 × 22 × lineCount ≥ the available height (A-9). */
export function resultFontSize(lineCount: number, availableHeight: number, fontScale: number): number {
  const base = 3 * RESULT_FONT_SIZE * lineCount < availableHeight ? RESULT_FONT_SIZE : RESULT_FONT_SIZE_SMALL;
  return base * fontScale;
}
