import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';

import type { ShareReferenceEntry, ShareReferenceResults } from '@facebreak/core';
import { jpegMetadata } from '@facebreak/core';

import { findShareResults, recordShareFrom, recordShareResults } from './record-share.ts';

async function jpeg(width: number, height: number, withExif = false): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    pixels[i] = (i / 3) % 256;
    pixels[i + 1] = 128;
    pixels[i + 2] = 40;
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 });
  return (withExif ? image.withMetadata({ exif: { IFD0: { Make: 'test' } } }) : image).toBuffer();
}

async function entry(caseId: ShareReferenceEntry['caseId'], withExif = false): Promise<ShareReferenceEntry> {
  const bytes = await jpeg(24, 16, withExif);
  return { caseId, width: 24, height: 16, jpegBase64: bytes.toString('base64'), exif: false };
}

function results(entries: ShareReferenceEntry[], overrides: Partial<ShareReferenceResults> = {}): ShareReferenceResults {
  return {
    version: 1,
    kind: 'share-reference',
    platform: 'android',
    appVariant: 'test',
    startedAt: '2026-12-18T10:00:00.000Z',
    finishedAt: '2026-12-18T10:01:00.000Z',
    error: null,
    results: entries,
    ...overrides,
  };
}

describe('golden:record-share', () => {
  let root: string;
  let from: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-record-share-'));
    from = mkdtempSync(join(tmpdir(), 'facebreak-share-artifact-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(from, { recursive: true, force: true });
  });

  it('writes one PNG per case under golden/references/share/<platform>/', async () => {
    const written = await recordShareResults(root, results([await entry('still-fit'), await entry('rtl')]));
    expect(written.map((w) => w.caseId)).toEqual(['still-fit', 'rtl']);
    for (const caseId of ['still-fit', 'rtl']) {
      const png = readFileSync(join(root, 'golden', 'references', 'share', 'android', `${caseId}.png`));
      const meta = await sharp(png).metadata();
      expect(meta.format).toBe('png');
      expect([meta.width, meta.height]).toEqual([24, 16]);
    }
  });

  it('decodes the shared pixels faithfully', async () => {
    const e = await entry('ancestry');
    await recordShareResults(root, results([e], { platform: 'ios' }));
    const png = readFileSync(join(root, 'golden', 'references', 'share', 'ios', 'ancestry.png'));
    const fromPng = await sharp(png).removeAlpha().raw().toBuffer();
    const fromJpeg = await sharp(Buffer.from(e.jpegBase64, 'base64')).raw().toBuffer();
    expect(fromPng.equals(fromJpeg)).toBe(true);
  });

  it('writes byte-identical PNGs for the same results (deterministic output)', async () => {
    const r = results([await entry('long-result')]);
    await recordShareResults(root, r);
    const path = join(root, 'golden', 'references', 'share', 'android', 'long-result.png');
    const first = readFileSync(path);
    await recordShareResults(root, r);
    expect(readFileSync(path).equals(first)).toBe(true);
  });

  it('refuses a case whose JPEG carries EXIF, and writes nothing', async () => {
    const withExif = await entry('still-zoom-pan', true);
    expect(jpegMetadata(Buffer.from(withExif.jpegBase64, 'base64')).exif).toBe(true);
    await expect(recordShareResults(root, results([await entry('still-fit'), withExif]))).rejects.toThrow(/still-zoom-pan: .*EXIF/);
    expect(() => readFileSync(join(root, 'golden', 'references', 'share', 'android', 'still-fit.png'))).toThrow();
  });

  it('refuses a case the device flagged as carrying metadata', async () => {
    const flagged = { ...(await entry('rtl')), exif: true };
    await expect(recordShareResults(root, results([flagged]))).rejects.toThrow(/rtl: .*EXIF/);
  });

  it('refuses a run that reported an error or has no cases', async () => {
    await expect(recordShareResults(root, results([], { error: 'crashed' }))).rejects.toThrow(/crashed/);
    await expect(recordShareResults(root, results([]))).rejects.toThrow(/no share cases/);
  });

  it('refuses a JPEG whose size disagrees with the results', async () => {
    const wrong = { ...(await entry('still-fit')), width: 30 };
    await expect(recordShareResults(root, results([wrong]))).rejects.toThrow(/24x16.*30x16/);
  });

  it('--from finds share-results.json anywhere under the downloaded artifact', async () => {
    const nested = join(from, 'golden', 'android', 'share');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(nested, 'share-results.json'), JSON.stringify(results([await entry('live-front-mirrored')])));
    writeFileSync(join(from, 'other.json'), '{}');
    expect(findShareResults(from)).toEqual([join(nested, 'share-results.json')]);
    const written = await recordShareFrom(root, from);
    expect(written).toEqual([expect.objectContaining({ platform: 'android', caseId: 'live-front-mirrored' })]);
  });

  it('--from fails clearly when there are no results', async () => {
    await expect(recordShareFrom(root, from)).rejects.toThrow(/no share-results.json/);
    await expect(recordShareFrom(root, join(from, 'missing'))).rejects.toThrow(/does not exist/);
  });
});
