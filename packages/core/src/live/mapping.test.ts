import { describe, expect, it } from '@jest/globals';

import { frameRectToView, resultFontSize } from './mapping.ts';

const rect = { left: 10, top: 20, right: 30, bottom: 60 };

describe('frameRectToView (cover fit)', () => {
  it('maps 1:1 when the sizes match', () => {
    expect(frameRectToView(rect, { width: 100, height: 100 }, { width: 100, height: 100 }, { fit: 'cover', mirrored: false })).toEqual(rect);
  });

  it('scales to the height and centres horizontally for a wider view... (view wider than frame)', () => {
    // frame 100x100, view 200x100: scale 2, the frame is 200x200, centred vertically (offset -50).
    expect(frameRectToView(rect, { width: 100, height: 100 }, { width: 200, height: 100 }, { fit: 'cover', mirrored: false })).toEqual({
      left: 20,
      top: 0,
      right: 60,
      bottom: 70,
    });
  });

  it('scales and centres for a taller view', () => {
    // frame 100x100, view 100x200: scale 2, offset x -50.
    expect(frameRectToView(rect, { width: 100, height: 100 }, { width: 100, height: 200 }, { fit: 'cover', mirrored: false })).toEqual({
      left: 0,
      top: 40,
      right: 10,
      bottom: 120,
    });
  });

  it('mirrors horizontally, swapping left and right', () => {
    expect(frameRectToView(rect, { width: 100, height: 100 }, { width: 100, height: 100 }, { fit: 'cover', mirrored: true })).toEqual({
      left: 70,
      top: 20,
      right: 90,
      bottom: 60,
    });
  });

  it('clips to the view and returns null when nothing is visible', () => {
    const off = { left: 0, top: 0, right: 20, bottom: 20 };
    // view 100x200 crops 25 frame pixels each side: the box is outside.
    expect(frameRectToView(off, { width: 100, height: 100 }, { width: 100, height: 200 }, { fit: 'cover', mirrored: false })).toBeNull();
    expect(frameRectToView(rect, { width: 0, height: 0 }, { width: 100, height: 100 }, { fit: 'cover', mirrored: false })).toBeNull();
  });
});

describe('resultFontSize (A-9)', () => {
  it('uses 22 × scale when the lines fit, 18 × scale otherwise', () => {
    expect(resultFontSize(1, 600, 1)).toBe(22);
    expect(resultFontSize(1, 66, 1)).toBe(18);
    expect(resultFontSize(1, 67, 1)).toBe(22);
    expect(resultFontSize(3, 150, 1.5)).toBe(27);
    expect(resultFontSize(2, 600, 2)).toBe(44);
  });
});
