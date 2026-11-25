import { describe, expect, it } from '@jest/globals';

import { nearestSourceIndex, resizeNearest } from './resize.ts';

/** An image whose red channel is the x index and green the y index of each pixel. */
function coordinateImage(width: number, height: number) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = x;
      data[i + 1] = y;
      data[i + 2] = 7;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function sampled(image: { width: number; height: number; data: Uint8Array }) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = 0; x < image.width; x++) xs.push(image.data[x * 4] ?? -1);
  for (let y = 0; y < image.height; y++) ys.push(image.data[y * image.width * 4 + 1] ?? -1);
  return { xs, ys };
}

describe('resizeNearest (Android createScaledBitmap, filter = false)', () => {
  it('samples the source pixel under each destination pixel centre for 7x5 -> 3x3', () => {
    // x: floor((dx + 0.5) * 7 / 3) = floor(1.1667), floor(3.5), floor(5.8333) = 1, 3, 5
    // y: floor((dy + 0.5) * 5 / 3) = floor(0.8333), floor(2.5), floor(4.1667) = 0, 2, 4
    const out = resizeNearest(coordinateImage(7, 5), 3, 3);
    expect(sampled(out)).toEqual({ xs: [1, 3, 5], ys: [0, 2, 4] });
  });

  it('downscales 360 -> 224 with hand-computed indices', () => {
    // floor((d + 0.5) * 360 / 224): d=0 -> 0, d=1 -> 2, d=2 -> 4, d=3 -> 5, d=111 -> 179, d=223 -> 359
    expect([0, 1, 2, 3, 111, 223].map((d) => nearestSourceIndex(d, 360, 224))).toEqual([0, 2, 4, 5, 179, 359]);
    const out = resizeNearest(coordinateImage(250, 3), 224, 3);
    expect(out.width).toBe(224);
    expect(sampled(out).xs.slice(0, 4)).toEqual([0, 1, 2, 3]);
  });

  it('upscales by repeating source pixels', () => {
    const out = resizeNearest(coordinateImage(2, 1), 4, 1);
    expect(sampled(out).xs).toEqual([0, 0, 1, 1]);
  });

  it('gives exact output dimensions and length, and keeps all four channels', () => {
    const out = resizeNearest(coordinateImage(17, 9), 224, 224);
    expect(out.width).toBe(224);
    expect(out.height).toBe(224);
    expect(out.data.length).toBe(224 * 224 * 4);
    expect([out.data[2], out.data[3]]).toEqual([7, 255]);
  });

  it('copies an image that is already the target size', () => {
    const image = coordinateImage(3, 3);
    const out = resizeNearest(image, 3, 3);
    expect(out.data).toEqual(image.data);
    expect(out.data).not.toBe(image.data);
  });

  it('rejects an invalid target size', () => {
    expect(() => resizeNearest(coordinateImage(2, 2), 0, 2)).toThrow(/invalid target size/);
  });
});
