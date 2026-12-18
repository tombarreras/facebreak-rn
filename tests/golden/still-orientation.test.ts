// 004 SC-005, host side (contracts/test-launch.md § Jest coverage; tasks T085): the orientation table
// (packages/core/src/still/orientation.ts, re-exported by modules/still-image/orientation-table.ts, applied
// by the module mock and mirrored by StillImageModule.kt's Matrix) turns each EXIF orientation 1-8 upright
// exactly as sharp's EXIF-aware rotate() does. The committed exif-<n>.jpg files share the same stored
// pixels and differ only in their orientation tag (scripts/fixtures/generate-synthetic.ts), so each file's
// reference is sharp's upright decode of that file (research A-31); exif-1 is the identity case.
// Compared as 16 x 16 thumbnails, max channel difference <= 24, by the helpers the device step uses.
import { join, resolve } from 'node:path';

import type { RgbaImage } from '@facebreak/core';
import { maxChannelDifference, orientRgba, STILL_ORIENTATION_FIXTURES, STILL_ORIENTATION_MAX_DIFFERENCE } from '@facebreak/core';
import sharp from 'sharp';

import { hostUpright, stillThumbnail } from '../../scripts/verify/checks/golden-device.ts';

const repoRoot = resolve(__dirname, '..', '..');

/** The stored pixels, ignoring the orientation tag. */
async function stored(n: number): Promise<RgbaImage> {
  const file = join(repoRoot, 'fixtures', 'synthetic', 'still', `exif-${n}.jpg`);
  const { data, info } = await sharp(file, { autoOrient: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

const upright = (n: number) => hostUpright(repoRoot, `still/exif-${n}`);
const difference = async (a: RgbaImage, b: RgbaImage) => maxChannelDifference(await stillThumbnail(a), await stillThumbnail(b));

describe('still orientation table against sharp (SC-005, host side)', () => {
  it('covers exif-1 to exif-8', () => {
    expect(STILL_ORIENTATION_FIXTURES).toHaveLength(8);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('exif-%i: the table output equals the upright decode', async (n) => {
    const expected = await upright(n);
    const actual = orientRgba(await stored(n), n);
    expect([actual.width, actual.height]).toEqual([expected.width, expected.height]);
    expect(await difference(actual, expected)).toBeLessThanOrEqual(STILL_ORIENTATION_MAX_DIFFERENCE);
  });

  it('exif-1 is stored upright (the identity reference)', async () => {
    expect(await difference(await stored(1), await upright(1))).toBeLessThanOrEqual(STILL_ORIENTATION_MAX_DIFFERENCE);
  });

  it('the comparison detects a wrong orientation (self-test)', async () => {
    for (const n of [2, 3, 4]) {
      expect(await difference(orientRgba(await stored(n), 1), await upright(n))).toBeGreaterThan(STILL_ORIENTATION_MAX_DIFFERENCE);
    }
    expect(await difference(orientRgba(await stored(6), 8), await upright(6))).toBeGreaterThan(STILL_ORIENTATION_MAX_DIFFERENCE);
  });
});
