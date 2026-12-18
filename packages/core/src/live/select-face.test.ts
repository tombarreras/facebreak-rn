import { describe, expect, it } from '@jest/globals';

import type { Rect } from '../geometry/face-box-expander.ts';
import { selectFace } from './select-face.ts';

const r = (left: number, top: number, w: number, h: number): Rect => ({ left, top, right: left + w, bottom: top + h });

describe('selectFace (FR-012, FR-013, A-1, A-2)', () => {
  it('returns null for no faces', () => {
    expect(selectFace([], 100, 100)).toBeNull();
  });

  it('keeps every face the detector returned by default: ML Kit minFaceSize is the FR-012 filter, as in native (A-1)', () => {
    expect(selectFace([r(0, 0, 9, 90)], 100, 100)).toEqual(r(0, 0, 9, 90));
  });

  it('with a 0.1 ratio, drops faces narrower than 10% of the frame width, keeping exactly 10%, ignoring height', () => {
    expect(selectFace([r(0, 0, 9, 90)], 100, 100, 0.1)).toBeNull();
    expect(selectFace([r(0, 0, 10, 2)], 100, 100, 0.1)).toEqual(r(0, 0, 10, 2));
  });

  it('picks the largest area', () => {
    expect(selectFace([r(0, 0, 20, 20), r(50, 50, 30, 30), r(10, 10, 25, 25)], 100, 100)).toEqual(r(50, 50, 30, 30));
  });

  it('breaks exact area ties by the centre nearest the frame centre', () => {
    const far = r(0, 0, 20, 20);
    const near = r(45, 30, 20, 20);
    expect(selectFace([far, near], 100, 100)).toBe(near);
    expect(selectFace([near, far], 100, 100)).toBe(near);
  });

  it('keeps detector order when area and distance are equal', () => {
    const a = r(10, 40, 20, 20);
    const b = r(70, 40, 20, 20);
    expect(selectFace([a, b], 100, 100)).toBe(a);
    expect(selectFace([b, a], 100, 100)).toBe(b);
  });

  it('accepts a custom minimum ratio', () => {
    expect(selectFace([r(0, 0, 20, 20)], 100, 100, 0.25)).toBeNull();
    expect(selectFace([r(0, 0, 20, 20)], 100, 100, 0.2)).not.toBeNull();
  });
});
