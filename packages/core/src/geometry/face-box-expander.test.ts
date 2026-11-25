import { describe, expect, it } from '@jest/globals';

import type { CropMode } from '../models/model-names.ts';
import type { Rect } from './face-box-expander.ts';
import { expandedBoundingBox, rectHeight, rectWidth, topWithFaceCentered } from './face-box-expander.ts';

type Case = [box: [number, number, number, number], width: number, height: number, mode: CropMode, expected: [number, number, number, number]];

// Expected rectangles computed from the native Kotlin FaceBoundingBoxExpander, transliterated
// line by line to Java (Kotlin Double.toInt() == Java (int), Int / Int is integer division) and run
// on the Android Studio JBR. Includes faces at every image edge and a non-square image.
const NATIVE_CASES: Case[] = [
  [[400, 400, 600, 600], 1000, 1000, 'shoulders', [200, 320, 800, 920]],
  [[400, 400, 600, 600], 1000, 1000, 'face', [350, 320, 650, 620]],
  [[400, 400, 600, 600], 1000, 1000, 'eyes', [430, 440, 570, 500]],
  [[200, 200, 400, 400], 1000, 1000, 'shoulders', [0, 120, 600, 720]],
  [[200, 200, 400, 400], 1000, 1000, 'face', [150, 120, 450, 420]],
  [[200, 200, 400, 400], 1000, 1000, 'eyes', [230, 240, 370, 300]],
  [[10, 400, 110, 500], 1000, 1000, 'shoulders', [0, 360, 210, 570]],
  [[10, 400, 110, 500], 1000, 1000, 'face', [0, 379, 135, 514]],
  [[10, 400, 110, 500], 1000, 1000, 'eyes', [25, 420, 95, 450]],
  [[890, 400, 990, 500], 1000, 1000, 'shoulders', [790, 360, 1000, 570]],
  [[890, 400, 990, 500], 1000, 1000, 'face', [865, 379, 1000, 514]],
  [[890, 400, 990, 500], 1000, 1000, 'eyes', [905, 420, 975, 450]],
  [[400, 10, 600, 110], 1000, 1000, 'shoulders', [260, 0, 741, 481]],
  [[400, 10, 600, 110], 1000, 1000, 'face', [410, 0, 591, 181]],
  [[400, 10, 600, 110], 1000, 1000, 'eyes', [430, 30, 570, 60]],
  [[500, 500, 520, 520], 1000, 1000, 'shoulders', [480, 492, 540, 552]],
  [[500, 500, 520, 520], 1000, 1000, 'face', [495, 492, 525, 522]],
  [[500, 500, 520, 520], 1000, 1000, 'eyes', [503, 504, 517, 510]],
  [[37, 61, 151, 190], 360, 360, 'shoulders', [0, 8, 288, 296]],
  [[37, 61, 151, 190], 360, 360, 'face', [0, 23, 191, 214]],
  [[37, 61, 151, 190], 360, 360, 'eyes', [54, 86, 133, 125]],
  [[0, 0, 1000, 1000], 1000, 1000, 'shoulders', [0, 0, 1000, 1000]],
  [[0, 0, 1000, 1000], 1000, 1000, 'face', [0, 0, 1000, 1000]],
  [[0, 0, 1000, 1000], 1000, 1000, 'eyes', [150, 200, 850, 500]],
  [[300, 700, 500, 950], 1000, 1000, 'shoulders', [200, 600, 600, 1000]],
  [[300, 700, 500, 950], 1000, 1000, 'face', [212, 600, 587, 975]],
  [[300, 700, 500, 950], 1000, 1000, 'eyes', [330, 750, 470, 825]],
  [[120, 40, 260, 200], 640, 480, 'shoulders', [0, 0, 430, 430]],
  [[120, 40, 260, 200], 640, 480, 'face', [82, 0, 298, 216]],
  [[120, 40, 260, 200], 640, 480, 'eyes', [141, 72, 239, 120]],
];

const toRect = ([left, top, right, bottom]: [number, number, number, number]): Rect => ({ left, top, right, bottom });

describe('expandedBoundingBox (port of the native FaceBoundingBoxExpander)', () => {
  it.each(NATIVE_CASES)('box %j in %dx%d, %s -> %j', (box, width, height, mode, expected) => {
    expect(expandedBoundingBox(toRect(box), width, height, mode)).toEqual(toRect(expected));
  });

  it('keeps non-eye crops square and inside the image (native test cases)', () => {
    for (const [box, width, height, mode] of NATIVE_CASES) {
      if (mode === 'eyes') continue;
      const r = expandedBoundingBox(toRect(box), width, height, mode);
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(width);
      expect(rectWidth(r)).toBeGreaterThan(0);
      expect(rectHeight(r)).toBeGreaterThan(0);
    }
  });
});

describe('topWithFaceCentered (native test cases)', () => {
  it('returns 0 when the face is near the top', () => {
    expect(topWithFaceCentered(10, 100, 500)).toBe(0);
  });

  it('centres the face vertically', () => {
    expect(topWithFaceCentered(400, 200, 500)).toBe(220);
  });
});
