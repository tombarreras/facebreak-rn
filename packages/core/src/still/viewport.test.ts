import { describe, expect, it } from '@jest/globals';

import {
  clampZoom,
  displayedRect,
  FIT_VIEWPORT,
  fitScale,
  frameBoxToView,
  MAX_ZOOM,
  MIN_ZOOM,
  PINCH_DAMPING,
  panBy,
  pinchStep,
  relayout,
  renderPlan,
  STILL_FRAME_MAX_SIDE,
} from './viewport.ts';

/** Native ScaleListener's two branches, in float64 (StillImageActivity.kt). */
function nativePinch(zoom: number, s: number): number {
  const next = s < 1 ? zoom * (1 - 0.1 * (1 - s)) : zoom * (1 + 0.1 * (s - 1));
  return Math.max(0.1, Math.min(next, 10));
}

describe('constants', () => {
  it('match data-model.md', () => {
    expect([MIN_ZOOM, MAX_ZOOM, PINCH_DAMPING, STILL_FRAME_MAX_SIDE]).toEqual([0.1, 10, 0.1, 2048]);
    expect(FIT_VIEWPORT).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });
});

describe('clampZoom', () => {
  it.each([
    [0.05, 0.1],
    [0.1, 0.1],
    [1, 1],
    [10, 10],
    [11, 10],
    [Number.NaN, 1],
    [Number.POSITIVE_INFINITY, 1],
    [Number.NEGATIVE_INFINITY, 1],
  ])('clampZoom(%p) = %p', (input, expected) => {
    expect(clampZoom(input)).toBe(expected);
  });

  it('stays in range over repeated steps', () => {
    let up = 1;
    let down = 1;
    for (let i = 0; i < 1000; i++) {
      up = pinchStep(up, 3);
      down = pinchStep(down, 0.2);
    }
    expect(up).toBe(MAX_ZOOM);
    expect(down).toBe(MIN_ZOOM);
  });
});

describe('pinchStep', () => {
  const zooms = [0.1, 0.5, 1, 2.5, 9.9, 10];
  const ratios = [0.5, 0.9, 0.99, 1, 1.01, 1.1, 2, 4];
  it.each(zooms.flatMap((z) => ratios.map((r) => [z, r] as const)))('zoom %p ratio %p equals native', (zoom, ratio) => {
    expect(Math.abs(pinchStep(zoom, ratio) - nativePinch(zoom, ratio))).toBeLessThanOrEqual(1e-12);
  });

  it('a non-finite ratio gives zoom 1 (defensive)', () => {
    expect(pinchStep(2, Number.NaN)).toBe(1);
  });
});

describe('panBy', () => {
  it('is unbounded', () => {
    expect(panBy(FIT_VIEWPORT, 1e6, -1e6)).toEqual({ zoom: 1, panX: 1e6, panY: -1e6 });
    expect(panBy({ zoom: 2, panX: 3, panY: 4 }, -5, 6)).toEqual({ zoom: 2, panX: -2, panY: 10 });
  });
});

describe('fitScale', () => {
  const portrait = { width: 360, height: 640 };
  const landscape = { width: 640, height: 360 };
  it.each([
    ['landscape image, portrait view', { width: 4000, height: 3000 }, portrait, 360 / 4000],
    ['portrait image, portrait view', { width: 3000, height: 4000 }, portrait, 360 / 3000],
    ['square image, portrait view', { width: 100, height: 100 }, portrait, 3.6],
    ['landscape image, landscape view', { width: 4000, height: 3000 }, landscape, 360 / 3000],
    ['portrait image, landscape view', { width: 3000, height: 4000 }, landscape, 360 / 4000],
    ['square image, landscape view', { width: 100, height: 100 }, landscape, 3.6],
  ])('%s', (_name, image, view, expected) => {
    expect(fitScale(image, view)).toBeCloseTo(expected, 12);
  });

  it('is 0 for an empty view or image', () => {
    expect(fitScale({ width: 0, height: 10 }, portrait)).toBe(0);
    expect(fitScale({ width: 10, height: 10 }, { width: 0, height: 0 })).toBe(0);
  });
});

describe('displayedRect', () => {
  const image = { width: 400, height: 300 };
  const view = { width: 200, height: 300 };
  it('is fit-centred at FIT_VIEWPORT', () => {
    expect(displayedRect(image, view, FIT_VIEWPORT)).toEqual({ left: 0, top: 75, right: 200, bottom: 225 });
  });
  it('centre moves with pan, not with zoom', () => {
    const zoomed = displayedRect(image, view, { zoom: 2, panX: 0, panY: 0 });
    expect((zoomed.left + zoomed.right) / 2).toBe(100);
    expect((zoomed.top + zoomed.bottom) / 2).toBe(150);
    expect(zoomed.right - zoomed.left).toBe(400);
    const panned = displayedRect(image, view, { zoom: 2, panX: 30, panY: -20 });
    expect((panned.left + panned.right) / 2).toBe(130);
    expect((panned.top + panned.bottom) / 2).toBe(130);
  });
});

describe('relayout', () => {
  it('keeps the image point under the view centre (US5 AC2)', () => {
    const image = { width: 4000, height: 3000 };
    const portrait = { width: 360, height: 640 };
    const landscape = { width: 640, height: 360 };
    const vp = { zoom: 3, panX: 50, panY: -40 };
    const next = relayout(vp, image, portrait, landscape);
    expect(next.zoom).toBe(3);
    // Image point at the view centre, in image px, before and after.
    const pointAt = (v: typeof vp, view: typeof portrait) => {
      const r = displayedRect(image, view, v);
      const s = (r.right - r.left) / image.width;
      return { x: (view.width / 2 - r.left) / s, y: (view.height / 2 - r.top) / s };
    };
    const before = pointAt(vp, portrait);
    const after = pointAt(next, landscape);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('returns the viewport unchanged for an empty view', () => {
    const vp = { zoom: 2, panX: 1, panY: 2 };
    expect(relayout(vp, { width: 10, height: 10 }, { width: 0, height: 0 }, { width: 10, height: 10 })).toBe(vp);
  });
});

describe('renderPlan', () => {
  const view = { width: 100, height: 200 };

  it('fit: frame is the view in physical pixels and covers the whole image', () => {
    const plan = renderPlan({ width: 400, height: 400 }, view, FIT_VIEWPORT, 2);
    expect(plan).toEqual({
      frameWidth: 200,
      frameHeight: 400,
      source: { left: 0, top: 0, right: 400, bottom: 400 },
      dest: { left: 0, top: 100, right: 200, bottom: 300 },
    });
  });

  it('zoom 0.1: grey border on all sides', () => {
    const plan = renderPlan({ width: 400, height: 400 }, view, { zoom: 0.1, panX: 0, panY: 0 }, 1);
    expect(plan?.source).toEqual({ left: 0, top: 0, right: 400, bottom: 400 });
    const dest = plan?.dest;
    expect(dest?.left).toBeCloseTo(45, 9);
    expect(dest?.right).toBeCloseTo(55, 9);
    expect(dest?.top).toBeCloseTo(95, 9);
    expect(dest?.bottom).toBeCloseTo(105, 9);
  });

  it('zoom 10: a small interior source rectangle', () => {
    const plan = renderPlan({ width: 400, height: 400 }, view, { zoom: 10, panX: 0, panY: 0 }, 1);
    // Displayed 1000 × 1000 pt centred at (50, 100): visible x in [0, 100] → image [180, 220].
    expect(plan?.source).toEqual({ left: 180, top: 160, right: 220, bottom: 240 });
    expect(plan?.dest).toEqual({ left: 0, top: 0, right: 100, bottom: 200 });
  });

  it('pan partly off the image', () => {
    const plan = renderPlan({ width: 400, height: 400 }, view, { zoom: 1, panX: 60, panY: 0 }, 1);
    // Displayed x in [60, 160]: visible [60, 100] → image [0, 160].
    expect(plan?.source).toEqual({ left: 0, top: 0, right: 160, bottom: 400 });
    expect(plan?.dest).toEqual({ left: 60, top: 50, right: 100, bottom: 150 });
  });

  it('pan fully off the image: source and dest are null', () => {
    expect(renderPlan({ width: 400, height: 400 }, view, { zoom: 10, panX: 4000, panY: 0 }, 1)).toEqual({
      frameWidth: 100,
      frameHeight: 200,
      source: null,
      dest: null,
    });
  });

  it.each([
    [1, 1],
    [64, 64],
  ])('%p × %p image', (w, h) => {
    const plan = renderPlan({ width: w, height: h }, view, FIT_VIEWPORT, 1);
    expect(plan?.source).toEqual({ left: 0, top: 0, right: w, bottom: h });
    expect(plan?.dest).toEqual({ left: 0, top: 50, right: 100, bottom: 150 });
  });

  it('caps the longest frame side at 2048', () => {
    const plan = renderPlan({ width: 1000, height: 1000 }, { width: 1200, height: 1600 }, FIT_VIEWPORT, 3);
    expect(plan?.frameHeight).toBe(2048);
    expect(plan?.frameWidth).toBe(1536);
  });

  it('non-integer pixel ratios round the frame size', () => {
    const plan = renderPlan({ width: 100, height: 100 }, { width: 411, height: 731 }, FIT_VIEWPORT, 2.625);
    expect(plan?.frameWidth).toBe(Math.round(411 * 2.625));
    expect(plan?.frameHeight).toBe(Math.round(731 * 2.625));
  });

  it('snaps the source outward to whole pixels and maps dest back', () => {
    const image = { width: 333, height: 333 };
    const plan = renderPlan(image, view, { zoom: 7.3, panX: 13.7, panY: -5.1 }, 1.5);
    expect(plan?.source).not.toBeNull();
    const s = plan?.source;
    const d = plan?.dest;
    if (!s || !d || !plan) throw new Error('expected a source');
    for (const v of [s.left, s.top, s.right, s.bottom]) expect(Number.isInteger(v)).toBe(true);
    // The dest covers the whole frame (zoomed in) or more, never less.
    expect(d.left).toBeLessThanOrEqual(0);
    expect(d.top).toBeLessThanOrEqual(0);
    expect(d.right).toBeGreaterThanOrEqual(plan.frameWidth);
    expect(d.bottom).toBeGreaterThanOrEqual(plan.frameHeight);
  });

  it('is null for a view with no area', () => {
    expect(renderPlan({ width: 10, height: 10 }, { width: 0, height: 100 }, FIT_VIEWPORT, 1)).toBeNull();
    expect(renderPlan({ width: 10, height: 10 }, view, FIT_VIEWPORT, 0)).toBeNull();
  });
});

describe('frameBoxToView', () => {
  it('is the inverse of the frame scale', () => {
    const plan = { frameWidth: 200, frameHeight: 400 };
    expect(frameBoxToView({ left: 20, top: 40, right: 100, bottom: 200 }, plan, { width: 100, height: 200 })).toEqual({ left: 10, top: 20, right: 50, bottom: 100 });
  });
  it('is null for an empty plan or view', () => {
    expect(frameBoxToView({ left: 0, top: 0, right: 1, bottom: 1 }, { frameWidth: 0, frameHeight: 1 }, { width: 1, height: 1 })).toBeNull();
    expect(frameBoxToView({ left: 0, top: 0, right: 1, bottom: 1 }, { frameWidth: 1, frameHeight: 1 }, { width: 0, height: 1 })).toBeNull();
  });
});
