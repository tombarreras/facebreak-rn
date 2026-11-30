import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { FixtureManifest } from '@facebreak/core';
import { parseFixtureManifest, toCanonicalJson } from '@facebreak/core';
import sharp from 'sharp';

import { DELEGATED_APPROVER } from './select.ts';
import { FIFTY_MP, FIFTY_MP_MIN_PIXELS, generateStills } from './still.ts';

const repoRoot = resolve(__dirname, '..', '..');

describe('fixtures:still (009 FR-027, R-11, A-15)', () => {
  let root: string;
  let dataset: string;
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-still-'));
    dataset = join(root, 'dataset');
    mkdirSync(join(dataset, 'gender', 'Female'), { recursive: true });
    await sharp({ create: { width: 5000, height: 3000, channels: 3, background: { r: 90, g: 60, b: 40 } } }).jpeg().toFile(join(dataset, 'gender', 'Female', 'two.jpg'));
    mkdirSync(join(root, 'fixtures', 'private', 'gender'), { recursive: true });
    await sharp({ create: { width: 512, height: 384, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toFile(join(root, 'fixtures', 'private', 'gender', 'pipeline-01.png'));
    const manifest: FixtureManifest = {
      version: 1,
      dataset: 'E:\\mldata',
      selectedAt: '2026-11-30T00:00:00Z',
      approvedBy: 'tombarreras',
      privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
      fixtures: [
        {
          id: 'gender/pipeline-01',
          level: 'pipeline',
          models: ['GenderModel2'],
          origin: { folder: 'gender', fileName: 'Female/two.jpg', license: 'bing-license-filter-unverified' },
          file: 'gender/pipeline-01.png',
          sha256: 'a'.repeat(64),
          width: 512,
          height: 384,
        },
      ],
    };
    mkdirSync(join(root, 'golden'), { recursive: true });
    writeFileSync(join(root, 'golden', 'fixtures.manifest.json'), toCanonicalJson('manifest', manifest));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('writes two-faces (capped at 4096 px) and the upscaled face into fixtures/private/still/ with manifest entries', async () => {
    const manifest = await generateStills({ repoRoot: root, dataset, twoFaces: 'gender/pipeline-01', face: 'gender/pipeline-01', fiftyMp: { width: 870, height: 580 } });
    const written = parseFixtureManifest(JSON.parse(readFileSync(join(root, 'golden', 'fixtures.manifest.json'), 'utf8')));
    expect(written).toEqual(parseFixtureManifest(manifest));
    const two = written.fixtures.find((f) => f.id === 'still/two-faces');
    expect(two).toMatchObject({ level: 'still', sharesFileWith: 'gender/pipeline-01', property: { faces: 2 }, approvedBy: DELEGATED_APPROVER, width: 4096 });
    const fifty = written.fixtures.find((f) => f.id === 'still/50mp');
    expect(fifty).toMatchObject({ level: 'still', property: { minPixels: FIFTY_MP_MIN_PIXELS }, width: 870, height: 580, approvedBy: DELEGATED_APPROVER });
    expect(fifty?.origin.fileName).toBe('gender/pipeline-01.png upscaled 870x580 lanczos3 q90');
    const meta = await sharp(readFileSync(join(root, 'fixtures', 'private', 'still', '50mp.jpg'))).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 870, 580]);
  });

  it('writes only still/50mp when no two-faces fixture is given, keeping the other fixtures', async () => {
    const manifest = await generateStills({ repoRoot: root, face: 'gender/pipeline-01', fiftyMp: { width: 870, height: 580 } });
    expect(manifest.fixtures.map((f) => f.id)).toEqual(['gender/pipeline-01', 'still/50mp']);
    expect(manifest.fixtures.find((f) => f.id === 'still/50mp')).toMatchObject({ level: 'still', property: { minPixels: FIFTY_MP_MIN_PIXELS }, approvedBy: DELEGATED_APPROVER });
  });

  it('needs the dataset when a two-faces fixture is given', async () => {
    await expect(generateStills({ repoRoot: root, twoFaces: 'gender/pipeline-01', face: 'gender/pipeline-01' })).rejects.toThrow(/--dataset is needed/);
  });

  it('upscales to 8700x5800 by default: at least 50,000,000 pixels', () => {
    expect(FIFTY_MP.width * FIFTY_MP.height).toBeGreaterThanOrEqual(FIFTY_MP_MIN_PIXELS);
  });

  it('writes only under fixtures/private/, which git ignores', () => {
    expect(readFileSync(join(repoRoot, '.gitignore'), 'utf8')).toMatch(/^fixtures\/private\/$/m);
  });

  it('rejects a two-faces source that is not a pipeline fixture', async () => {
    await expect(generateStills({ repoRoot: root, dataset, twoFaces: 'gender/pipeline-09', face: 'gender/pipeline-01' })).rejects.toThrow(/not in golden/);
  });
});
