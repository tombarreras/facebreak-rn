// Still-screen viewport maths and render plans (data-model.md § Viewport, RenderPlan; contracts/
// still-core.md § still/viewport.ts; FR-015, FR-016, FR-024; research §3, A-6, A-7, A-9).
// Units: image pixels (px), view points (pt), frame pixels (fpx).
import type { Rect } from '../geometry/face-box-expander.ts';
import type { Size } from '../live/mapping.ts';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 10;
/** Native ScaleListener: zoom moves at a tenth of the finger spread (FR-015). */
export const PINCH_DAMPING = 0.1;
/** Dark grey outside the image (FR-024), as a CSS colour and as RGBA. */
export const STILL_FILL = '#444444';
export const STILL_FILL_RGBA: readonly [number, number, number, number] = [68, 68, 68, 255];
/** Longest side of the working copy (research §2, A-8). */
export const WORKING_MAX_SIDE = 4096;
/** Native CLASSIFIED_IMAGE_QUALITY. */
export const WORKING_JPEG_QUALITY = 95;
/** Longest side of a classified frame (research §3, A-9). */
export const STILL_FRAME_MAX_SIDE = 2048;

export interface Viewport {
  /** Relative to fit-centred; within [MIN_ZOOM, MAX_ZOOM]. */
  readonly zoom: number;
  /** pt: offset of the displayed image centre from the view centre; unbounded. */
  readonly panX: number;
  readonly panY: number;
}

export const FIT_VIEWPORT: Viewport = { zoom: 1, panX: 0, panY: 0 };

/**
 * The view (pt) the test-only `stillViewports` presets are written for; the test controls carry a
 * preset over to the device's view with `relayout` (004 research A-28).
 */
export const PRESET_REFERENCE_VIEW: Size = { width: 360, height: 640 };

export interface PlanRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface RenderPlan {
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** Integer source rectangle inside the image; null when no image pixel is visible (all grey). */
  readonly source: PlanRect | null;
  /** Where `source` lands in the frame (fpx, fractional allowed). */
  readonly dest: PlanRect | null;
}

/** Clamps to [MIN_ZOOM, MAX_ZOOM]; a non-finite zoom becomes 1 (defensive). */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/** One pinch event: `ratio` is the scale since the previous event (A-6). */
export function pinchStep(zoom: number, ratio: number): number {
  return clampZoom(zoom * (1 + PINCH_DAMPING * (ratio - 1)));
}

/** Moves the image by (dx, dy) points, with no bounds (FR-015). */
export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, panX: vp.panX + dx, panY: vp.panY + dy };
}

const hasArea = (s: Size): boolean => s.width > 0 && s.height > 0 && Number.isFinite(s.width) && Number.isFinite(s.height);

/** Points per image pixel at fit-centred (zoom 1). */
export function fitScale(image: Size, view: Size): number {
  if (!hasArea(image) || !hasArea(view)) return 0;
  return Math.min(view.width / image.width, view.height / image.height);
}

/** The displayed image rectangle, in view points. */
export function displayedRect(image: Size, view: Size, vp: Viewport): Rect {
  const scale = fitScale(image, view) * vp.zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  const cx = view.width / 2 + vp.panX;
  const cy = view.height / 2 + vp.panY;
  return { left: cx - width / 2, top: cy - height / 2, right: cx + width / 2, bottom: cy + height / 2 };
}

/** The same image point stays at the view centre after a resize; zoom unchanged (US5 AC2). */
export function relayout(vp: Viewport, image: Size, oldView: Size, newView: Size): Viewport {
  const before = fitScale(image, oldView);
  const after = fitScale(image, newView);
  if (before <= 0 || after <= 0) return vp;
  const k = after / before;
  return { zoom: vp.zoom, panX: vp.panX * k, panY: vp.panY * k };
}

/**
 * The frame to classify for a viewport: the view in physical pixels (capped at `maxSide`), the
 * visible part of the image snapped outward to whole pixels, and where it lands in the frame.
 * Drawing source → dest over a STILL_FILL frame equals native's scale-then-draw. Null when the view
 * or the image has no area.
 */
export function renderPlan(image: Size, view: Size, vp: Viewport, pixelRatio: number, maxSide: number = STILL_FRAME_MAX_SIDE): RenderPlan | null {
  if (!hasArea(image) || !hasArea(view) || !(pixelRatio > 0) || !Number.isFinite(pixelRatio)) return null;
  const rawW = view.width * pixelRatio;
  const rawH = view.height * pixelRatio;
  const k = Math.min(1, maxSide / Math.max(rawW, rawH));
  const frameWidth = Math.max(1, Math.min(maxSide, Math.round(rawW * k)));
  const frameHeight = Math.max(1, Math.min(maxSide, Math.round(rawH * k)));
  const sx = frameWidth / view.width;
  const sy = frameHeight / view.height;
  const shown = displayedRect(image, view, vp);
  const d = { left: shown.left * sx, top: shown.top * sy, right: shown.right * sx, bottom: shown.bottom * sy };
  const dw = d.right - d.left;
  const dh = d.bottom - d.top;
  if (!(dw > 0) || !(dh > 0)) return { frameWidth, frameHeight, source: null, dest: null };
  const visLeft = Math.max(0, d.left);
  const visTop = Math.max(0, d.top);
  const visRight = Math.min(frameWidth, d.right);
  const visBottom = Math.min(frameHeight, d.bottom);
  if (visRight <= visLeft || visBottom <= visTop) return { frameWidth, frameHeight, source: null, dest: null };
  // Image pixels per frame pixel along each axis.
  const px = image.width / dw;
  const py = image.height / dh;
  const source = {
    left: Math.max(0, Math.floor((visLeft - d.left) * px)),
    top: Math.max(0, Math.floor((visTop - d.top) * py)),
    right: Math.min(image.width, Math.ceil((visRight - d.left) * px)),
    bottom: Math.min(image.height, Math.ceil((visBottom - d.top) * py)),
  };
  if (source.right <= source.left || source.bottom <= source.top) return { frameWidth, frameHeight, source: null, dest: null };
  const dest = {
    left: d.left + source.left / px,
    top: d.top + source.top / py,
    right: d.left + source.right / px,
    bottom: d.top + source.bottom / py,
  };
  return { frameWidth, frameHeight, source, dest };
}

/** A frame rectangle in view points (frame and view share an aspect ratio); null for an empty plan or view. */
export function frameBoxToView(box: Rect, plan: Pick<RenderPlan, 'frameWidth' | 'frameHeight'>, view: Size): Rect | null {
  if (!(plan.frameWidth > 0) || !(plan.frameHeight > 0) || !hasArea(view)) return null;
  const sx = view.width / plan.frameWidth;
  const sy = view.height / plan.frameHeight;
  return { left: box.left * sx, top: box.top * sy, right: box.right * sx, bottom: box.bottom * sy };
}
