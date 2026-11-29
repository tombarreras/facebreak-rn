import { describe, expect, it } from '@jest/globals';

import { cropFace, cropRgba, isValidCrop } from './bitmap-cropper.ts';

function image(width: number, height: number) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([x, y, 0, 255], (y * width + x) * 4);
  return { width, height, data };
}

describe('cropRgba (Bitmap.createBitmap(bitmap, x, y, w, h))', () => {
  it('copies the rectangle', () => {
    const out = cropRgba(image(10, 8), { left: 2, top: 3, right: 5, bottom: 7 });
    expect([out.width, out.height]).toEqual([3, 4]);
    expect([...out.data.slice(0, 4)]).toEqual([2, 3, 0, 255]);
    expect([...out.data.slice(-4)]).toEqual([4, 6, 0, 255]);
  });

  it('falls back to a copy of the whole image when the rectangle leaves the image, like the native catch', () => {
    const src = image(10, 8);
    for (const r of [
      { left: -1, top: 0, right: 5, bottom: 5 },
      { left: 0, top: 0, right: 11, bottom: 5 },
      { left: 3, top: 3, right: 3, bottom: 6 },
    ]) {
      expect(isValidCrop(src, r)).toBe(false);
      const out = cropRgba(src, r);
      expect([out.width, out.height]).toEqual([10, 8]);
      expect(out.data).toEqual(src.data);
    }
  });
});

describe('cropFace (BitmapCropper.cropBitmap)', () => {
  it('crops to the expanded box for each crop mode', () => {
    const src = image(100, 100);
    const face = { left: 40, top: 40, right: 60, bottom: 60 };
    // Native: shoulders [20, 32, 80, 92], face [35, 32, 65, 62], eyes [43, 44, 57, 50]
    expect(cropFace(src, face, 'shoulders')).toMatchObject({ width: 60, height: 60 });
    expect(cropFace(src, face, 'face')).toMatchObject({ width: 30, height: 30 });
    const eyes = cropFace(src, face, 'eyes');
    expect([eyes.width, eyes.height]).toEqual([14, 6]);
    expect([...eyes.data.slice(0, 2)]).toEqual([43, 44]);
  });

  it('clamps at the image edges', () => {
    const out = cropFace(image(100, 100), { left: 0, top: 0, right: 30, bottom: 30 }, 'shoulders');
    expect(out.width).toBe(out.height);
    expect(out.width).toBeLessThanOrEqual(100);
  });
});
