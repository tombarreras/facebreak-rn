import { describe, expect, it } from '@jest/globals';

import type { RgbaImage } from '../image/rgba.ts';
import { pixelAt } from '../image/rgba.ts';
import { renderReference } from './reference-render.ts';
import { FIT_VIEWPORT, renderPlan } from './viewport.ts';

const GREY = [68, 68, 68, 255];

/** A 4 × 4 image whose pixel (x, y) is (x * 10, y * 10, 200, 255). */
function grid(): RgbaImage {
  const data = new Uint8Array(4 * 4 * 4);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const i = (y * 4 + x) * 4;
      data.set([x * 10, y * 10, 200, 255], i);
    }
  return { width: 4, height: 4, data };
}

describe('renderReference', () => {
  it('fit: the image fills the frame exactly', () => {
    const plan = renderPlan({ width: 4, height: 4 }, { width: 4, height: 4 }, FIT_VIEWPORT, 1);
    if (!plan) throw new Error('plan');
    const out = renderReference(grid(), plan);
    expect(out.data.length).toBe(plan.frameWidth * plan.frameHeight * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(pixelAt(out, x, y)).toEqual([x * 10, y * 10, 200, 255]);
  });

  it('zoom-out: a dark grey border around the image', () => {
    // View 8 × 8, image 4 × 4 at zoom 0.5 → displayed 4 × 4 in the middle.
    const plan = renderPlan({ width: 4, height: 4 }, { width: 8, height: 8 }, { zoom: 0.5, panX: 0, panY: 0 }, 1);
    if (!plan) throw new Error('plan');
    const out = renderReference(grid(), plan);
    expect(pixelAt(out, 0, 0)).toEqual(GREY);
    expect(pixelAt(out, 7, 7)).toEqual(GREY);
    expect(pixelAt(out, 1, 4)).toEqual(GREY);
    expect(pixelAt(out, 2, 2)).toEqual([0, 0, 200, 255]);
    expect(pixelAt(out, 5, 5)).toEqual([30, 30, 200, 255]);
  });

  it('zoom-in: an interior part of the image fills the frame', () => {
    // View 4 × 4 at zoom 2: displayed 8 × 8 centred → image [1, 3] × [1, 3] fills the frame.
    const plan = renderPlan({ width: 4, height: 4 }, { width: 4, height: 4 }, { zoom: 2, panX: 0, panY: 0 }, 1);
    if (!plan) throw new Error('plan');
    expect(plan.source).toEqual({ left: 1, top: 1, right: 3, bottom: 3 });
    const out = renderReference(grid(), plan);
    expect(pixelAt(out, 0, 0)).toEqual([10, 10, 200, 255]);
    expect(pixelAt(out, 1, 1)).toEqual([10, 10, 200, 255]);
    expect(pixelAt(out, 2, 2)).toEqual([20, 20, 200, 255]);
    expect(pixelAt(out, 3, 0)).toEqual([20, 10, 200, 255]);
  });

  it('fully off the image: all dark grey and opaque', () => {
    const plan = renderPlan({ width: 4, height: 4 }, { width: 4, height: 4 }, { zoom: 1, panX: 100, panY: 0 }, 1);
    if (!plan) throw new Error('plan');
    const out = renderReference(grid(), plan);
    expect(out.data.length).toBe(64);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(pixelAt(out, x, y)).toEqual(GREY);
  });

  it('composites transparent pixels onto dark grey', () => {
    const image = { width: 1, height: 1, data: new Uint8Array([255, 0, 0, 0]) };
    const plan = renderPlan({ width: 1, height: 1 }, { width: 2, height: 2 }, FIT_VIEWPORT, 1);
    if (!plan) throw new Error('plan');
    const out = renderReference(image, plan);
    expect(pixelAt(out, 0, 0)).toEqual(GREY);
  });
});
