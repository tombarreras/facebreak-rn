import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseFixtureManifest } from '@facebreak/core';
import sharp from 'sharp';

import { DATASET_FOLDERS, roundRobin, selectFixtures } from './select.ts';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function image(path: string, seed: number, width = 600, height = 400) {
  mkdirSync(join(path, '..'), { recursive: true });
  await sharp({ create: { width, height, channels: 3, background: { r: seed % 256, g: (seed * 7) % 256, b: (seed * 13) % 256 } } })
    .jpeg()
    .toFile(path);
}

describe('scripts/fixtures/select.ts', () => {
  let root: string;
  let dataset: string;

  beforeAll(async () => {
    dataset = mkdtempSync(join(tmpdir(), 'facebreak-dataset-'));
    // A dataset laid out like E:\mldata: <folder>/<label>/<image>.
    const eyes = DATASET_FOLDERS.EyeColorModel3;
    const emotions = DATASET_FOLDERS.EmotionsModel1600;
    const jaw = DATASET_FOLDERS.JawModel5;
    let seed = 1;
    for (const label of ['Blue Eyes', 'Brown Eyes']) {
      for (let i = 0; i < 4; i++) {
        const name = `${label}-${i}.jpg`;
        await image(join(dataset, eyes.model, label, name), seed++);
        if (i < 2) await image(join(dataset, eyes.pipeline, label, name), seed++, 1200, 900);
      }
    }
    for (const label of ['Angry', 'Happy', 'Sad']) {
      for (let i = 0; i < 2; i++) await image(join(dataset, emotions.model, label, `${label}${i}.jpg`), seed++);
    }
    for (const label of ['Beard', 'Clear']) {
      for (let i = 0; i < 3; i++) await image(join(dataset, jaw.model, label, `${label}${i}.jpg`), seed++);
    }
  }, 120_000);

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-select-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });
  afterAll(() => {
    rmSync(dataset, { recursive: true, force: true });
  });

  const select = () =>
    selectFixtures({ dataset, repoRoot: root, models: ['EyeColorModel3', 'EmotionsModel1600', 'JawModel5'], now: () => new Date('2026-11-25T00:00:00Z'), log: () => undefined });

  it('picks 5 per model deterministically: sorted by file SHA-256, round-robin over labels', async () => {
    const { manifest } = await select();
    const eyes = manifest.fixtures.filter((f) => f.level === 'model' && f.models[0] === 'EyeColorModel3');
    expect(eyes.map((f) => f.id)).toEqual(['eye-color/model-01', 'eye-color/model-02', 'eye-color/model-03', 'eye-color/model-04', 'eye-color/model-05']);
    // Labels alternate: Blue, Brown, Blue, Brown, Blue.
    expect(eyes.map((f) => f.origin.fileName.split('/')[0])).toEqual(['Blue Eyes', 'Brown Eyes', 'Blue Eyes', 'Brown Eyes', 'Blue Eyes']);
    // Within a label, images come in SHA-256 order of the original file.
    const blue = eyes.filter((f) => f.origin.fileName.startsWith('Blue')).map((f) => sha256(readFileSync(join(dataset, f.origin.folder, f.origin.fileName))));
    expect(blue).toEqual([...blue].sort());
  }, 120_000);

  it('converts to PNG with the longest side <= 512 and records size and checksum', async () => {
    const { manifest } = await select();
    for (const f of manifest.fixtures) {
      const bytes = readFileSync(join(root, 'fixtures', 'private', ...f.file.split('/')));
      const meta = await sharp(bytes).metadata();
      expect(meta.format).toBe('png');
      expect(Math.max(f.width, f.height)).toBeLessThanOrEqual(512);
      expect([meta.width, meta.height]).toEqual([f.width, f.height]);
      expect(sha256(bytes)).toBe(f.sha256);
      expect(f.origin.license).toBe('bing-license-filter-unverified');
    }
    expect(manifest.fixtures.find((f) => f.id === 'eye-color/model-01')).toMatchObject({ width: 512, height: 341 });
  }, 120_000);

  it('adds the pipeline originals with matching file names, at most 3 per model', async () => {
    const { manifest } = await select();
    const pipeline = manifest.fixtures.filter((f) => f.level === 'pipeline' && f.models[0] === 'EyeColorModel3');
    expect(pipeline.length).toBeGreaterThan(0);
    expect(pipeline.length).toBeLessThanOrEqual(3);
    const modelNames = manifest.fixtures.filter((f) => f.level === 'model' && f.models[0] === 'EyeColorModel3').map((f) => f.origin.fileName);
    for (const p of pipeline) {
      // 009 A-9: the EyeColorModel3 originals are the full photos in features (features-eyes holds eye strips).
      expect(p.origin.folder).toBe('features');
      expect(modelNames).toContain(p.origin.fileName);
    }
  }, 120_000);

  it('records no pipeline fixtures for a model with no originals (A-7)', async () => {
    const { manifest } = await select();
    expect(manifest.fixtures.filter((f) => f.level === 'pipeline' && f.models[0] === 'JawModel5')).toEqual([]);
    expect(manifest.fixtures.filter((f) => f.level === 'model' && f.models[0] === 'JawModel5')).toHaveLength(5);
  }, 120_000);

  it('uses the emotions folder for EmotionsModel1600 and the _test folder for EyeColorModel3 (A-6)', async () => {
    const { manifest } = await select();
    expect(manifest.fixtures.find((f) => f.id === 'emotions/model-01')?.origin.folder).toBe('emotions');
    expect(manifest.fixtures.find((f) => f.id === 'eye-color/model-01')?.origin.folder).toBe('features-eyes_test');
  }, 120_000);

  it('writes a valid manifest and a contact sheet, and a second run gives an identical manifest', async () => {
    const first = await select();
    expect(() => parseFixtureManifest(first.manifest)).not.toThrow();
    expect(existsSync(first.contactSheet)).toBe(true);
    const text = readFileSync(join(root, 'golden', 'fixtures.manifest.json'), 'utf8');
    await selectFixtures({ dataset, repoRoot: root, models: ['EyeColorModel3', 'EmotionsModel1600', 'JawModel5'], now: () => new Date('2027-01-01T00:00:00Z'), log: () => undefined });
    expect(readFileSync(join(root, 'golden', 'fixtures.manifest.json'), 'utf8')).toBe(text);
  }, 120_000);

  it('reports models with fewer than 5 candidates', async () => {
    const result = await selectFixtures({ dataset, repoRoot: root, models: ['AgeModel5'], log: () => undefined });
    expect(result.shortModels).toEqual(['AgeModel5']);
  }, 120_000);
});

describe('roundRobin', () => {
  it('takes one per group per round until it has enough', () => {
    expect(roundRobin([[1, 2, 3], [10], [20, 21]], 5)).toEqual([1, 10, 20, 2, 21]);
    expect(roundRobin([[1], [2]], 5)).toEqual([1, 2]);
  });
});
