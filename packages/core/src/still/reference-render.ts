// Reference renderer for a RenderPlan (contracts/still-core.md § still/viewport.ts; test support,
// also used by the still-image module's Jest mock). Nearest-neighbour sampling over an opaque
// STILL_FILL frame: the pixel-level statement of "the classified region equals the visible
// viewport, with dark grey outside the image" (US3 AC3, AC4; FR-016, FR-024). The native module
// draws the same plan with bilinear filtering.
import type { RgbaImage } from '../image/rgba.ts';
import { assertRgba } from '../image/rgba.ts';
import type { RenderPlan } from './viewport.ts';
import { STILL_FILL_RGBA } from './viewport.ts';

export function renderReference(image: RgbaImage, plan: RenderPlan, fill: readonly [number, number, number, number] = STILL_FILL_RGBA): RgbaImage {
  assertRgba(image);
  const { frameWidth: w, frameHeight: h, source, dest } = plan;
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = fill[0];
    out[i + 1] = fill[1];
    out[i + 2] = fill[2];
    out[i + 3] = 255;
  }
  if (source === null || dest === null) return { width: w, height: h, data: out };
  const dw = dest.right - dest.left;
  const dh = dest.bottom - dest.top;
  const sw = source.right - source.left;
  const sh = source.bottom - source.top;
  if (!(dw > 0) || !(dh > 0) || sw <= 0 || sh <= 0) return { width: w, height: h, data: out };
  const x0 = Math.max(0, Math.floor(dest.left));
  const x1 = Math.min(w, Math.ceil(dest.right));
  const y0 = Math.max(0, Math.floor(dest.top));
  const y1 = Math.min(h, Math.ceil(dest.bottom));
  for (let y = y0; y < y1; y++) {
    const cy = y + 0.5;
    if (cy < dest.top || cy >= dest.bottom) continue;
    const sy = Math.min(source.bottom - 1, Math.max(source.top, source.top + Math.floor(((cy - dest.top) / dh) * sh)));
    for (let x = x0; x < x1; x++) {
      const cx = x + 0.5;
      if (cx < dest.left || cx >= dest.right) continue;
      const sx = Math.min(source.right - 1, Math.max(source.left, source.left + Math.floor(((cx - dest.left) / dw) * sw)));
      const si = (sy * image.width + sx) * 4;
      const di = (y * w + x) * 4;
      // Transparent source pixels were composited onto the fill at prepare time (A-24); the frame is opaque.
      const a = (image.data[si + 3] ?? 255) / 255;
      out[di] = Math.round((image.data[si] ?? 0) * a + fill[0] * (1 - a));
      out[di + 1] = Math.round((image.data[si + 1] ?? 0) * a + fill[1] * (1 - a));
      out[di + 2] = Math.round((image.data[si + 2] ?? 0) * a + fill[2] * (1 - a));
      out[di + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}
