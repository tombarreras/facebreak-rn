// fixtures:select changes of 009 (research R-6, A-8, A-9; contracts/golden-amendments.md "Selector").
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parseFixtureManifest, toCanonicalJson } from '@facebreak/core';
import sharp from 'sharp';

import { censusSkipReason, DATASET_FOLDERS, DELEGATED_APPROVER, originalFileName, parseModelList, readCensus, selectFixtures } from './select.ts';

async function image(path: string, seed: number, width = 600, height = 400) {
  mkdirSync(join(path, '..'), { recursive: true });
  await sharp({ create: { width, height, channels: 3, background: { r: seed % 256, g: (seed * 7) % 256, b: (seed * 13) % 256 } } })
    .jpeg()
    .toFile(path);
}

describe('fixtures:select (009)', () => {
  let root: string;
  let dataset: string;
  const gender = DATASET_FOLDERS.GenderModel2;
  const eyes = DATASET_FOLDERS.EyeColorModel3;
  const logs: string[] = [];

  beforeAll(async () => {
    dataset = mkdtempSync(join(tmpdir(), 'facebreak-dataset009-'));
    let seed = 300;
    // Cropped test files carry a crop-mode prefix; the originals do not (A-8).
    for (const label of ['Female', 'Male']) {
      for (let i = 0; i < 4; i++) {
        await image(join(dataset, gender.model, label, `body_${label}${i}.jpg`), seed++);
        await image(join(dataset, gender.pipeline, label, `${label}${i}.jpg`), seed++, 900, 700);
      }
    }
    // Eye colour: held-out eye strips, full photos in features/ (A-9), plus a photo that is not in
    // the held-out split and must never be chosen.
    for (const label of ['Blue Eyes', 'Brown Eyes']) {
      for (let i = 0; i < 3; i++) {
        await image(join(dataset, eyes.model, label, `${label}${i}.jpg`), seed++, 232, 73);
        await image(join(dataset, eyes.pipeline, label, `${label}${i}.jpg`), seed++, 1200, 800);
      }
      await image(join(dataset, eyes.pipeline, label, 'training-only.jpg'), seed++, 1200, 800);
    }
    // Jaw has held-out images but no originals at all.
    for (const label of ['Beard', 'Clear']) {
      for (let i = 0; i < 3; i++) await image(join(dataset, DATASET_FOLDERS.JawModel5.model, label, `${label}${i}.jpg`), seed++);
    }
  }, 180_000);
  afterAll(() => rmSync(dataset, { recursive: true, force: true }));

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-select009-'));
    logs.length = 0;
    // The state 001 left: model-level fixtures for every listed model and no pipeline fixtures.
    const { manifest } = await selectFixtures({ dataset, repoRoot: root, models: ['EyeColorModel3', 'GenderModel2', 'JawModel5'], log: () => undefined });
    const modelLevelOnly = { ...manifest, approvedBy: 'tombarreras', fixtures: manifest.fixtures.filter((f) => f.level === 'model') };
    writeFileSync(join(root, 'golden', 'fixtures.manifest.json'), toCanonicalJson('manifest', modelLevelOnly));
  }, 180_000);
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const read = () => parseFixtureManifest(JSON.parse(readFileSync(join(root, 'golden', 'fixtures.manifest.json'), 'utf8')));
  const pipelineOf = (model: string) => read().fixtures.filter((f) => f.level === 'pipeline' && f.models.some((m) => m === model));

  it('strips the crop-mode prefix to find the originals', async () => {
    await selectFixtures({ dataset, repoRoot: root, models: ['GenderModel2'], searchHeldOut: true, log: () => undefined });
    const pipeline = pipelineOf('GenderModel2');
    expect(pipeline).toHaveLength(3);
    for (const f of pipeline) {
      expect(f.origin.folder).toBe('gender');
      expect(f.origin.fileName).not.toMatch(/\/body_/);
    }
    expect(originalFileName('shoulders_abc.jpg')).toBe('abc.jpg');
    expect(originalFileName('eyes_x.jpg')).toBe('x.jpg');
    expect(originalFileName('plain.jpg')).toBe('plain.jpg');
  }, 120_000);

  it('takes EyeColorModel3 originals from features, only for names in the held-out split', async () => {
    await selectFixtures({ dataset, repoRoot: root, models: ['EyeColorModel3'], searchHeldOut: true, log: () => undefined });
    const pipeline = pipelineOf('EyeColorModel3');
    expect(pipeline).toHaveLength(3);
    for (const f of pipeline) {
      expect(f.origin.folder).toBe('features');
      expect(f.origin.fileName).not.toContain('training-only');
    }
  }, 120_000);

  it('keeps every other model byte for byte, continues the numbering and marks new fixtures with the delegated approver', async () => {
    const before = read();
    const jaw = JSON.stringify(before.fixtures.filter((f) => f.models.includes('JawModel5')));
    const first = await selectFixtures({ dataset, repoRoot: root, models: ['GenderModel2'], searchHeldOut: true, log: () => undefined });
    expect(JSON.stringify(first.manifest.fixtures.filter((f) => f.models.includes('JawModel5')))).toBe(jaw);
    expect(pipelineOf('GenderModel2').every((f) => f.approvedBy === DELEGATED_APPROVER)).toBe(true);
    expect(first.manifest.approvedBy).toBe(before.approvedBy);
    // Drop one and select again: the others stay and the new one continues the numbering.
    const kept = first.manifest.fixtures.filter((f) => f.id !== 'gender/pipeline-02');
    writeFileSync(join(root, 'golden', 'fixtures.manifest.json'), toCanonicalJson('manifest', { ...first.manifest, fixtures: kept }));
    await selectFixtures({ dataset, repoRoot: root, models: ['GenderModel2'], searchHeldOut: true, log: () => undefined });
    expect(pipelineOf('GenderModel2').map((f) => f.id)).toEqual(['gender/pipeline-01', 'gender/pipeline-03', 'gender/pipeline-04']);
  }, 120_000);

  it('drops a pipeline fixture whose census is a near-tie, printing the skip, and never picks that photo again', async () => {
    await selectFixtures({ dataset, repoRoot: root, models: ['GenderModel2'], searchHeldOut: true, log: () => undefined });
    const first = read().fixtures.find((f) => f.id === 'gender/pipeline-01');
    const census = new Map([['gender/pipeline-01', [{ faceCount: 2, faceAreas: [1000, 970] }]]]);
    await selectFixtures({ dataset, repoRoot: root, models: ['GenderModel2'], searchHeldOut: true, census, log: (l) => logs.push(l) });
    expect(logs).toContain(`skip gender/${first?.origin.fileName ?? ''}: near-tie (faces 1000 and 970 px²)`);
    const pipeline = pipelineOf('GenderModel2');
    expect(pipeline.map((f) => f.id)).not.toContain('gender/pipeline-01');
    expect(pipeline).toHaveLength(3);
    expect(pipeline.some((f) => f.origin.fileName === first?.origin.fileName)).toBe(false);
    expect(censusSkipReason(new Map([['x', [{ faceCount: 0, faceAreas: [] }]]]), 'x')).toBe('no face found');
  }, 120_000);

  it('reports a model left below its pipeline minimum with the folders searched', async () => {
    const result = await selectFixtures({ dataset, repoRoot: root, models: ['JawModel5'], searchHeldOut: true, log: () => undefined });
    expect(result.shortPipelineModels).toEqual([
      { model: 'JawModel5', count: 0, min: 3, searched: [join(dataset, 'features-jaw_cropped_test'), join(dataset, 'features-jaw')] },
    ]);
  }, 120_000);

  it('fails naming a missing dataset path', async () => {
    await expect(selectFixtures({ dataset: join(dataset, 'nope'), repoRoot: root, log: () => undefined })).rejects.toThrow(/dataset .*nope does not exist/);
  });

  it('reads the census from golden-results.json and from a references folder, and parses --models', () => {
    const dir = join(root, 'census');
    mkdirSync(join(dir, 'pipeline'), { recursive: true });
    writeFileSync(join(dir, 'pipeline', 'JawModel5.json'), JSON.stringify({ outputs: [{ fixtureId: 'jaw/pipeline-01', faceCount: 1, faceAreas: [400] }] }));
    writeFileSync(join(root, 'results.json'), JSON.stringify({ results: [{ fixtureId: 'jaw/pipeline-02', faceCount: 0, faceAreas: [] }] }));
    expect([...readCensus(dir).keys()]).toEqual(['jaw/pipeline-01']);
    expect(readCensus(join(root, 'results.json')).get('jaw/pipeline-02')).toEqual([{ faceCount: 0, faceAreas: [] }]);
    expect(parseModelList('GenderModel2,EyeColorModel3')).toEqual(['GenderModel2', 'EyeColorModel3']);
    expect(() => parseModelList('Gender')).toThrow(/unknown model/);
  });
});
