// The committed still images for 004 (009 FR-027 - FR-029, research R-11, A-14).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { sha256Hex } from '@facebreak/core';
import sharp from 'sharp';

import type { SyntheticManifest } from './generate-synthetic.ts';
import { generateSynthetic } from './generate-synthetic.ts';

const committedDir = resolve(__dirname, '..', '..', 'fixtures', 'synthetic');
const committed = JSON.parse(readFileSync(join(committedDir, 'synthetic.json'), 'utf8')) as SyntheticManifest;
const at = (dir: string, file: string) => join(dir, ...file.split('/'));

describe('fixtures/synthetic/still/', () => {
  let first: string;
  let second: string;
  beforeAll(async () => {
    first = mkdtempSync(join(tmpdir(), 'facebreak-still-a-'));
    second = mkdtempSync(join(tmpdir(), 'facebreak-still-b-'));
    await generateSynthetic(first);
    await generateSynthetic(second);
  }, 60_000);
  afterAll(() => {
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  });

  it('lists exif-1 to exif-8, transparent and corrupt, each with a property and a 004 purpose', () => {
    expect(committed.stills.map((s) => [s.id, s.property])).toEqual([
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`still/exif-${n}`, { orientation: n }]),
      ['still/transparent', { alpha: true }],
      ['still/corrupt', { undecodable: true }],
    ]);
    for (const still of committed.stills) expect(still.purpose).toMatch(/^004: /);
  });

  it('gives byte-identical files on two runs, equal to the committed ones', () => {
    for (const still of committed.stills) {
      const a = readFileSync(at(first, still.file));
      expect(Buffer.compare(a, readFileSync(at(second, still.file)))).toBe(0);
      expect(sha256Hex(a)).toBe(still.sha256);
      expect(sha256Hex(readFileSync(at(committedDir, still.file)))).toBe(still.sha256);
    }
  });

  it('writes EXIF orientation 1 to 8 into exif-<n>.jpg', async () => {
    for (let n = 1; n <= 8; n++) {
      const meta = await sharp(readFileSync(at(first, `still/exif-${n}.jpg`))).metadata();
      expect([meta.format, meta.orientation]).toEqual(['jpeg', n]);
    }
  });

  it('gives transparent.png an alpha channel with a transparent region', async () => {
    const { data, info } = await sharp(readFileSync(at(first, 'still/transparent.png'))).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);
    expect(data[(info.width - 1) * 4 + 3]).toBe(255);
  });

  it('makes corrupt.jpg start like a JPEG but fail to decode', async () => {
    const bytes = readFileSync(at(first, 'still/corrupt.jpg'));
    expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    await expect(sharp(bytes).raw().toBuffer()).rejects.toThrow();
  });
});
