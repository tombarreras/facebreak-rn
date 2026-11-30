import { describe, expect, it } from '@jest/globals';

import { GoldenFormatError, parseFixtureManifest, parseGoldenResults, parseModelsLock, parseReferenceFile } from './schemas.ts';
import { fixture, hex, lock, manifest, output, reference, resultFor } from './test-data.ts';

type Mutable = Record<string, unknown>;
const clone = <T>(v: T): Mutable => JSON.parse(JSON.stringify(v)) as Mutable;

function problems(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof GoldenFormatError) return error.problems.join('\n');
    throw error;
  }
  return '';
}

describe('parseModelsLock', () => {
  it('accepts a valid lock', () => {
    expect(parseModelsLock(lock()).models).toHaveLength(14);
  });

  it.each([
    ['source.repo', (v: Mutable) => ((v.source as Mutable).repo = 'faces-ml-models')],
    ['source.commit', (v: Mutable) => ((v.source as Mutable).commit = 'abc123')],
    ['exactly 14', (v: Mutable) => (v.models as unknown[]).pop()],
    ['sorted by name', (v: Mutable) => (v.models as unknown[]).reverse()],
    ['fileName', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).fileName = 'Age.tflite')],
    ['sha256', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).sha256 = 'XYZ')],
    ['sizeBytes', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).sizeBytes = 0)],
    ['cropMode must be shoulders', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).cropMode = 'face')],
    ['labels', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).labels = [])],
    ['name', (v: Mutable) => (((v.models as Mutable[])[0] as Mutable).name = 'AgeModel4')],
  ])('rejects a bad %s', (rule, mutate) => {
    const value = clone(lock());
    mutate(value);
    expect(problems(() => parseModelsLock(value))).toContain(rule);
  });
});

describe('parseFixtureManifest', () => {
  it('accepts a valid manifest, with approvedBy null or a name', () => {
    expect(parseFixtureManifest(manifest()).fixtures).toHaveLength(70);
    expect(parseFixtureManifest({ ...manifest(), approvedBy: 'maintainer' }).approvedBy).toBe('maintainer');
  });

  const first = (v: Mutable) => (v.fixtures as Mutable[])[0] as Mutable;
  it.each([
    ['id must look like', (v: Mutable) => (first(v).id = 'Age/Model-1')],
    ['unique', (v: Mutable) => (((v.fixtures as Mutable[])[1] as Mutable).id = first(v).id)],
    ['level must be', (v: Mutable) => (first(v).level = 'crop')],
    ['id level part', (v: Mutable) => (first(v).level = 'pipeline')],
    ['exactly one model', (v: Mutable) => (first(v).models = ['AgeModel5', 'JawModel5'])],
    ['origin.folder', (v: Mutable) => ((first(v).origin as Mutable).folder = '')],
    ['origin.fileName', (v: Mutable) => ((first(v).origin as Mutable).fileName = '')],
    ['origin.license', (v: Mutable) => delete (first(v).origin as Mutable).license],
    ['sha256', (v: Mutable) => (first(v).sha256 = hex('g'))],
    ['width and height', (v: Mutable) => (first(v).width = 0)],
    ['longest side', (v: Mutable) => (first(v).height = 513)],
    ['approvedBy', (v: Mutable) => (v.approvedBy = 42)],
    ['sorted by id', (v: Mutable) => (v.fixtures as unknown[]).reverse()],
  ])('rejects a bad %s', (rule, mutate) => {
    const value = clone(manifest());
    mutate(value);
    expect(problems(() => parseFixtureManifest(value))).toContain(rule);
  });

  it('allows a pipeline fixture to serve several models', () => {
    const pipeline = { ...fixture('AgeModel5', 1, 'pipeline'), models: ['AgeModel5', 'GenderModel2'] };
    const value = { ...manifest(), fixtures: [...manifest().fixtures, pipeline].sort((a, b) => (a.id < b.id ? -1 : 1)) };
    expect(() => parseFixtureManifest(value)).not.toThrow();
  });
});

describe('parseReferenceFile', () => {
  const ref = reference('JawModel5', [output('jaw/model-01'), output('jaw/model-02', { A: 0.4, B: 0.4, C: 0.2 })]);

  it('accepts a valid file, including ties at the top', () => {
    expect(parseReferenceFile(ref, ['A', 'B', 'C']).outputs[1]?.topLabels).toEqual(['A', 'B']);
  });

  it('accepts numeric labels whose tensor order an object cannot keep (AgeModel5: "1", "10", "100", "11")', () => {
    const labels = ['1', '10', '100', '11'];
    const scores: Record<string, number> = {};
    for (const l of labels) scores[l] = l === '10' ? 0.7 : 0.1;
    const value = clone(ref);
    out0(value).scores = scores;
    out0(value).topLabels = ['10'];
    (value.outputs as unknown[]).splice(1);
    expect(() => parseReferenceFile(value, labels)).not.toThrow();
  });

  it('accepts a pipeline entry with no face', () => {
    const noFace = { fixtureId: 'jaw/pipeline-01', inputSha256: null, faceFound: false, topLabels: [], scores: {} };
    expect(() => parseReferenceFile(reference('JawModel5', [noFace], 'pipeline'))).not.toThrow();
  });

  const out0 = (v: Mutable) => (v.outputs as Mutable[])[0] as Mutable;
  it.each([
    ['model must be', (v: Mutable) => (v.model = 'Nope')],
    ['level must be', (v: Mutable) => (v.level = 'crop')],
    ['modelSha256', (v: Mutable) => (v.modelSha256 = 'short')],
    ['fixtureId', (v: Mutable) => (out0(v).fixtureId = 'bad id')],
    ['inputSha256 may be null only', (v: Mutable) => (out0(v).inputSha256 = null)],
    ['faceFound must be true at model level', (v: Mutable) => (out0(v).faceFound = false)],
    ['exactly one score for every label', (v: Mutable) => (out0(v).scores = { B: 0.7, A: 0.1 })],
    ['exactly one score for every label', (v: Mutable) => (out0(v).scores = { A: 0.1, B: 0.7, C: 0.1, D: 0.1 })],
    ['all labels tied at the top', (v: Mutable) => (out0(v).topLabels = ['A'])],
    ['sorted by fixtureId', (v: Mutable) => (v.outputs as unknown[]).reverse()],
  ])('rejects a bad %s', (rule, mutate) => {
    const value = clone(ref);
    mutate(value);
    expect(problems(() => parseReferenceFile(value, ['A', 'B', 'C']))).toContain(rule);
  });
});

describe('parseGoldenResults', () => {
  const ref = reference('JawModel5', [output('jaw/model-01')]);
  const results = {
    version: 1,
    platform: 'android',
    appVariant: 'test',
    runtime: 'react-native-fast-tflite 3.0.1',
    startedAt: '2026-11-25T00:00:00Z',
    finishedAt: '2026-11-25T00:01:00Z',
    error: null,
    results: [resultFor(ref, ref.outputs[0] ?? output('jaw/model-01'))],
  };

  it('accepts a valid results file, and a non-null error', () => {
    expect(parseGoldenResults(results).results).toHaveLength(1);
    expect(parseGoldenResults({ ...results, error: 'model failed to load', results: [] }).error).toBe('model failed to load');
  });

  it.each([
    ['platform', (v: Mutable) => (v.platform = 'web')],
    ['durationMs', (v: Mutable) => (((v.results as Mutable[])[0] as Mutable).durationMs = -1)],
    ['error must be', (v: Mutable) => (v.error = 5)],
  ])('rejects a bad %s', (rule, mutate) => {
    const value = clone(results);
    mutate(value);
    expect(problems(() => parseGoldenResults(value))).toContain(rule);
  });
});

describe('009 additions (contracts/golden-amendments.md)', () => {
  const pipeline = () => ({ ...manifest(), fixtures: [...manifest().fixtures, fixture('JawModel5', 1, 'pipeline')].sort((a, b) => (a.id < b.id ? -1 : 1)) });
  const still = (extra: Record<string, unknown> = {}) => ({
    id: 'still/two-faces',
    level: 'still',
    models: [],
    origin: { folder: 'derived', fileName: 'jaw/pipeline-01.png', license: 'bing-license-filter-unverified' },
    file: 'still/two-faces.jpg',
    sha256: hex('c'),
    width: 4096,
    height: 3072,
    property: { faces: 2 },
    purpose: '004: a photo with two faces',
    sharesFileWith: 'jaw/pipeline-01',
    ...extra,
  });
  const withStill = (extra: Record<string, unknown> = {}) => {
    const m = pipeline();
    return { ...m, fixtures: [...m.fixtures, still(extra)] };
  };

  it('accepts per-fixture approvedBy (a name or null) and pipelineExcluded at pipeline level', () => {
    const m = pipeline();
    const fixtures = m.fixtures.map((f) => (f.id === 'jaw/pipeline-01' ? { ...f, approvedBy: 'claude (delegated by tombarreras)', pipelineExcluded: { reason: 'near-tie on ios' } } : f));
    expect(parseFixtureManifest({ ...m, fixtures }).fixtures.find((f) => f.id === 'jaw/pipeline-01')?.pipelineExcluded).toEqual({ reason: 'near-tie on ios' });
    expect(parseFixtureManifest({ ...m, fixtures: m.fixtures.map((f, i) => (i === 0 ? { ...f, approvedBy: null } : f)) })).toBeTruthy();
  });

  it.each([
    ['pipelineExcluded is allowed only at pipeline level', (f: Mutable) => (f.pipelineExcluded = { reason: 'x' })],
    ['approvedBy must be null or a name', (f: Mutable) => (f.approvedBy = '')],
  ])('rejects %s', (rule, mutate) => {
    const value = clone(manifest());
    mutate((value.fixtures as Mutable[])[0] as Mutable);
    expect(problems(() => parseFixtureManifest(value))).toContain(rule);
  });

  it('rejects an empty pipelineExcluded reason', () => {
    const m = pipeline();
    const fixtures = m.fixtures.map((f) => (f.id === 'jaw/pipeline-01' ? { ...f, pipelineExcluded: { reason: ' ' } } : f));
    expect(problems(() => parseFixtureManifest({ ...m, fixtures }))).toContain('non-empty reason');
  });

  it('accepts a still fixture: still/<name>, no models, larger than 512 px, with property, purpose and sharesFileWith', () => {
    expect(parseFixtureManifest(withStill()).fixtures.at(-1)?.level).toBe('still');
    expect(parseFixtureManifest(withStill({ id: 'still/50mp', width: 8700, height: 5800, property: { minPixels: 50_000_000 }, sharesFileWith: undefined })).fixtures.at(-1)?.width).toBe(8700);
  });

  it.each([
    ['id must look like still/', { id: 'still/Two_Faces' }],
    ['property is required for a still fixture', { property: undefined }],
    ['orientation must be 1 to 8', { property: { orientation: 9 } }],
    ['exactly one of', { property: { alpha: true, faces: 2 } }],
    ['purpose is required', { purpose: '' }],
    ['is not a pipeline fixture in the manifest', { sharesFileWith: 'jaw/pipeline-09' }],
    ['sharesFileWith must name a pipeline fixture', { sharesFileWith: 'still/other' }],
  ])('rejects a still fixture where %s', (rule, extra) => {
    expect(problems(() => parseFixtureManifest(withStill(extra)))).toContain(rule);
  });

  it('allows property, purpose and sharesFileWith only on still fixtures', () => {
    const value = clone(manifest());
    ((value.fixtures as Mutable[])[0] as Mutable).purpose = 'x';
    expect(problems(() => parseFixtureManifest(value))).toContain('purpose is allowed only for still fixtures');
  });

  it('accepts a face census on pipeline outputs and results', () => {
    const out = { ...output('jaw/pipeline-01'), faceCount: 3, faceAreas: [2000, 900] };
    expect(parseReferenceFile(reference('JawModel5', [out], 'pipeline')).outputs[0]).toMatchObject({ faceCount: 3, faceAreas: [2000, 900] });
    expect(parseReferenceFile(reference('JawModel5', [{ ...output('jaw/pipeline-01'), faceFound: false, inputSha256: null, topLabels: [], scores: {}, faceCount: 0, faceAreas: [] }], 'pipeline'))).toBeTruthy();
    const ref = reference('JawModel5', [out], 'pipeline');
    expect(parseGoldenResults({ version: 1, platform: 'ios', appVariant: 'test', runtime: 'x', startedAt: '2026-11-25T00:00:00Z', finishedAt: '2026-11-25T00:00:01Z', error: null, results: [resultFor(ref, out, { faceCount: 3, faceAreas: [2000, 900] })] }).results[0]?.faceCount).toBe(3);
  });

  it.each([
    ['only pipeline-level outputs carry', 'model', { faceCount: 1, faceAreas: [10] }],
    ['faceCount must be an integer', 'pipeline', { faceCount: -1, faceAreas: [] }],
    ['faceAreas must be 0 to 2', 'pipeline', { faceCount: 3, faceAreas: [3, 2, 1] }],
    ['faceAreas must be 0 to 2', 'pipeline', { faceCount: 1, faceAreas: [10.5] }],
    ['descending', 'pipeline', { faceCount: 2, faceAreas: [10, 20] }],
  ] as const)('rejects a census where %s', (rule, level, census) => {
    const id = level === 'model' ? 'jaw/model-01' : 'jaw/pipeline-01';
    expect(problems(() => parseReferenceFile(reference('JawModel5', [{ ...output(id), ...census }], level)))).toContain(rule);
  });

  it('still parses 001 references and manifests without the new fields', () => {
    expect(parseReferenceFile(reference('JawModel5', [output('jaw/pipeline-01')], 'pipeline')).outputs[0]).not.toHaveProperty('faceCount');
    expect(parseFixtureManifest(manifest()).fixtures[0]).not.toHaveProperty('approvedBy');
  });
});
