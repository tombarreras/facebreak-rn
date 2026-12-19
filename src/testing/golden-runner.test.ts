import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { FixtureManifest, ModelsLock } from '@facebreak/core';
import {
  buildInputTensor,
  decodePngToRgba,
  inputSha256,
  parseGoldenResults,
  parseShareReferenceResults,
  parseStillOrientationResults,
  SHARE_REFERENCE_CASES,
  STILL_FILL,
  STILL_ORIENTATION_FIXTURES,
  WORKING_MAX_SIDE,
} from '@facebreak/core';

import * as shareImageModule from '../../modules/share-image';
import { composeShareFile } from '../adapters/share/share-composer';
import type { GoldenRunnerDeps, ShareReferenceDeps, StillOrientationDeps } from './golden-runner';
import { GOLDEN_RUNNER_MARKER, runGolden, runShareReferences, runStillOrientation } from './golden-runner';

const png = readFileSync(join(resolve(__dirname, '..', '..'), 'fixtures', 'synthetic', 'gradient.png'));
const SHA = 'e'.repeat(64);

const lock: ModelsLock = {
  version: 1,
  source: { repo: 'tombarreras/faces-ml-models', commit: 'a'.repeat(40) },
  models: [
    { name: 'GenderModel2', fileName: 'GenderModel2.tflite', sha256: SHA, sizeBytes: 1, cropMode: 'shoulders', premium: false, labels: ['Female', 'Male'] },
    { name: 'JawModel5', fileName: 'JawModel5.tflite', sha256: SHA, sizeBytes: 1, cropMode: 'shoulders', premium: false, labels: ['Beard', 'Clear'] },
  ],
};

const fx = (id: string, level: 'model' | 'pipeline', models: ('GenderModel2' | 'JawModel5')[]) => ({
  id,
  level,
  models,
  origin: { folder: 'f', fileName: 'x.jpg', license: 'bing-license-filter-unverified' },
  file: `${id}.png`,
  sha256: SHA,
  width: 64,
  height: 64,
});

const manifest: FixtureManifest = {
  version: 1,
  dataset: 'E:\\mldata',
  selectedAt: '2026-11-25T00:00:00Z',
  approvedBy: null,
  privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
  fixtures: [
    fx('gender/model-01', 'model', ['GenderModel2']),
    fx('gender/pipeline-01', 'pipeline', ['GenderModel2']),
    fx('jaw/model-01', 'model', ['JawModel5']),
    fx('jaw/pipeline-01', 'pipeline', ['JawModel5']),
  ],
};

function deps(overrides: Partial<GoldenRunnerDeps> = {}) {
  const written: string[] = [];
  const progress: string[] = [];
  const d: GoldenRunnerDeps = {
    lock,
    manifest,
    loadModel: (name, labels) =>
      Promise.resolve({ name, labels, run: () => Promise.resolve(Object.fromEntries(labels.map((l, i) => [l, i === 0 ? 0.75 : 0.25]))) }),
    modelSha256: () => Promise.resolve(SHA),
    readFixture: () => Promise.resolve({ png: new Uint8Array(png), uri: 'file:///fixture.png' }),
    detectFace: (uri) => Promise.resolve(uri ? { left: 10, top: 10, right: 40, bottom: 40 } : null),
    writeResults: (json) => {
      written.push(json);
      return Promise.resolve();
    },
    onProgress: (done, total) => progress.push(`${done}/${total}`),
    now: () => new Date('2026-11-25T00:00:00Z'),
    clock: () => 0,
    ...overrides,
  };
  return { d, written, progress };
}

const options = { platform: 'android' as const, appVariant: 'test' };

describe('release-guard marker (009 FR-010)', () => {
  it('exports FACEBREAK_GOLDEN_RUNNER as a runtime value, so the test bundle keeps it', () => {
    expect(GOLDEN_RUNNER_MARKER).toBe('FACEBREAK_GOLDEN_RUNNER');
  });
});

describe('runGolden', () => {
  it.each([
    ['model', ['gender/model-01', 'jaw/model-01']],
    ['pipeline', ['gender/pipeline-01', 'jaw/pipeline-01']],
    ['all', ['gender/model-01', 'gender/pipeline-01', 'jaw/model-01', 'jaw/pipeline-01']],
  ] as const)('runs every %s-level manifest fixture through its models', async (level, ids) => {
    const { d, written } = deps();
    const results = await runGolden({ ...options, level }, d);
    expect(results.results.map((r) => r.fixtureId)).toEqual(ids);
    expect(written).toHaveLength(1);
    expect(parseGoldenResults(JSON.parse(written[0] ?? '{}'))).toEqual(results);
  });

  it('writes golden-results.json in the contract shape with the bundled model SHA-256', async () => {
    const { d } = deps();
    const results = await runGolden({ ...options, level: 'model' }, d);
    expect(results).toMatchObject({ version: 1, platform: 'android', appVariant: 'test', runtime: 'react-native-fast-tflite 3.0.1', error: null });
    const tensor = buildInputTensor(decodePngToRgba(new Uint8Array(png)));
    expect(results.results[0]).toEqual({
      fixtureId: 'gender/model-01',
      model: 'GenderModel2',
      level: 'model',
      modelSha256: SHA,
      inputSha256: inputSha256(tensor),
      faceFound: true,
      topLabels: ['Female'],
      scores: { Female: 0.75, Male: 0.25 },
      durationMs: 0,
    });
  });

  it('crops to the detected face at pipeline level, and records no face as faceFound false', async () => {
    const { d } = deps({ detectFace: () => Promise.resolve(null) });
    const results = await runGolden({ ...options, level: 'pipeline' }, d);
    expect(results.results[0]).toMatchObject({ faceFound: false, inputSha256: null, topLabels: [], scores: {} });
    const withFace = await runGolden({ ...options, level: 'pipeline' }, deps().d);
    expect(withFace.results[0]?.faceFound).toBe(true);
    expect(withFace.results[0]?.inputSha256).not.toBe(results.results[0]?.inputSha256);
  });

  it('reports progress as <done>/<total>', async () => {
    const { d, progress } = deps();
    await runGolden({ ...options, level: 'all' }, d);
    expect(progress).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4']);
  });

  it('limits the run to goldenModels', async () => {
    const results = await runGolden({ ...options, level: 'all', models: ['JawModel5'] }, deps().d);
    expect(results.results.every((r) => r.model === 'JawModel5')).toBe(true);
  });

  it('writes a non-null error when a model fails to load', async () => {
    const { d, written } = deps({ loadModel: () => Promise.reject(new Error('bad flatbuffer')) });
    const results = await runGolden({ ...options, level: 'model' }, d);
    expect(results.error).toBe('model GenderModel2 failed to load: bad flatbuffer');
    expect(JSON.parse(written[0] ?? '{}')).toMatchObject({ error: 'model GenderModel2 failed to load: bad flatbuffer' });
  });
});

describe('runGolden on the iOS simulator without a face detector (research A-13)', () => {
  it('runs the model level and reports the pipeline level as not run through error', async () => {
    const { d } = deps({ detectFace: () => Promise.reject(new Error('ML Kit has no arm64 simulator slice')) });
    const results = await runGolden({ platform: 'ios', appVariant: 'test', level: 'all' }, d);
    expect(results.results.map((r) => r.fixtureId)).toEqual(['gender/model-01', 'jaw/model-01']);
    expect(results.error).toBe('detector unavailable on iOS simulator: ML Kit has no arm64 simulator slice');
  });

  it('treats a detector failure on Android as a run error', async () => {
    const { d } = deps({ detectFace: () => Promise.reject(new Error('boom')) });
    const results = await runGolden({ platform: 'android', appVariant: 'test', level: 'pipeline' }, d);
    expect(results.error).toBe('boom');
  });
});

describe('runGolden face census (009 FR-014, FR-017)', () => {
  it('records the census of every face while classifying the largest', async () => {
    const small = { left: 0, top: 0, right: 20, bottom: 20 };
    const large = { left: 10, top: 10, right: 50, bottom: 50 };
    const { d } = deps({ detectFaces: () => Promise.resolve([small, large]) });
    const viaFaces = await runGolden({ ...options, level: 'pipeline' }, d);
    expect(viaFaces.results[0]).toMatchObject({ faceFound: true, faceCount: 2, faceAreas: [1600, 400] });
    // The crop is the largest face: same input as a detector that returns only that face.
    const onlyLarge = await runGolden({ ...options, level: 'pipeline' }, deps({ detectFace: () => Promise.resolve(large) }).d);
    expect(viaFaces.results[0]?.inputSha256).toBe(onlyLarge.results[0]?.inputSha256);
    expect(parseGoldenResults(JSON.parse(JSON.stringify(viaFaces)))).toEqual(viaFaces);
  });

  it('classifies the face selectFace picks: the nearer the centre of two equal faces (002 FR-041)', async () => {
    const { width, height } = decodePngToRgba(new Uint8Array(png));
    const side = Math.ceil(width / 4);
    const corner = { left: 0, top: 0, right: side, bottom: side };
    const left = Math.floor((width - side) / 2);
    const top = Math.floor((height - side) / 2);
    const centre = { left, top, right: left + side, bottom: top + side };
    const both = await runGolden({ ...options, level: 'pipeline' }, deps({ detectFaces: () => Promise.resolve([corner, centre]) }).d);
    const onlyCentre = await runGolden({ ...options, level: 'pipeline' }, deps({ detectFaces: () => Promise.resolve([centre]) }).d);
    expect(both.results[0]?.inputSha256).toBe(onlyCentre.results[0]?.inputSha256);
    expect(both.results[0]).toMatchObject({ faceFound: true, faceCount: 2 });
  });

  it('classifies a face ML Kit returned even when its box is narrower than 10% of the image width, as native does, in either detector branch (002 FR-041, research A-1)', async () => {
    const { width, height } = decodePngToRgba(new Uint8Array(png));
    const narrow = { left: 0, top: 0, right: Math.max(1, Math.floor(width / 10) - 1), bottom: height };
    const viaFaces = await runGolden({ ...options, level: 'pipeline' }, deps({ detectFaces: () => Promise.resolve([narrow]) }).d);
    expect(viaFaces.results[0]).toMatchObject({ faceFound: true, faceCount: 1 });
    expect(viaFaces.results[0]?.inputSha256).toEqual(expect.any(String));
    const seen: number[][] = [];
    const viaFace = await runGolden(
      { ...options, level: 'pipeline' },
      deps({
        detectFace: (_uri, w, h) => {
          seen.push([w, h]);
          return Promise.resolve(narrow);
        },
      }).d,
    );
    expect(viaFace.results[0]).toMatchObject({ faceFound: true, faceCount: 1 });
    expect(seen[0]).toEqual([width, height]);
  });

  it('records faceCount 0 and no areas when no face is found, and no census at model level', async () => {
    const results = await runGolden({ ...options, level: 'all' }, deps({ detectFaces: () => Promise.resolve([]) }).d);
    expect(results.results.find((r) => r.fixtureId === 'gender/pipeline-01')).toMatchObject({ faceFound: false, faceCount: 0, faceAreas: [] });
    expect(results.results.find((r) => r.fixtureId === 'gender/model-01')).not.toHaveProperty('faceCount');
  });

  it('skips pipeline fixtures with pipelineExcluded and still-image fixtures', async () => {
    const extra: FixtureManifest = {
      ...manifest,
      fixtures: [
        ...manifest.fixtures.map((f) => (f.id === 'jaw/pipeline-01' ? { ...f, pipelineExcluded: { reason: 'near-tie' } } : f)),
        { ...fx('gender/pipeline-01', 'pipeline', []), id: 'still/two-faces', level: 'still' as const, property: { faces: 2 }, purpose: '004', width: 4096, height: 3000 },
      ],
    };
    const results = await runGolden({ ...options, level: 'all' }, deps({ manifest: extra }).d);
    expect(results.results.map((r) => r.fixtureId)).toEqual(['gender/model-01', 'gender/pipeline-01', 'jaw/model-01']);
  });
});

// 004 SC-005 device part (tasks T085): the still-orientation step of the golden runner.
describe('runStillOrientation', () => {
  function deps(overrides: Partial<StillOrientationDeps> = {}) {
    const calls: string[] = [];
    const written: string[] = [];
    const sizes = new Map<string, { width: number; height: number }>();
    const base: StillOrientationDeps = {
      fixtureUri: (id) => Promise.resolve(`asset://${id}`),
      workPath: (id) => `cache://${id}.jpg`,
      prepareImage: (uri, path, options) => {
        calls.push(`prepare ${uri} -> ${path} ${options.maxSide} ${options.fill} ${options.quality}`);
        const size = uri.endsWith('-6') ? { width: 2, height: 3 } : { width: 3, height: 2 };
        sizes.set(path, size);
        return Promise.resolve(size);
      },
      openImage: (path) => Promise.resolve(path.length),
      renderViewport: (_handle, plan) => {
        calls.push(`render ${plan.frameWidth}x${plan.frameHeight} ${JSON.stringify(plan.source)} ${JSON.stringify(plan.dest)}`);
        return Promise.resolve(new Uint8Array(plan.frameWidth * plan.frameHeight * 4).fill(7));
      },
      closeImage: () => Promise.resolve(void calls.push('close')),
      deleteFile: (path) => void calls.push(`delete ${path}`),
      writeResults: (json) => Promise.resolve(void written.push(json)),
      now: () => new Date('2026-01-01T00:00:00.000Z'),
      ...overrides,
    };
    return { base, calls, written };
  }

  it('prepares each exif fixture as the still screen does and writes its upright pixels 1:1', async () => {
    const { base, calls, written } = deps();
    const results = await runStillOrientation({ platform: 'android', appVariant: 'test' }, base);
    expect(results.error).toBeNull();
    expect(results.results.map((r) => r.fixtureId)).toEqual([...STILL_ORIENTATION_FIXTURES]);
    expect(results.results.find((r) => r.fixtureId === 'still/exif-6')).toMatchObject({ width: 2, height: 3, rgbaHex: '07'.repeat(24) });
    expect(calls.slice(0, 4)).toEqual([
      `prepare asset://still/exif-1 -> cache://still/exif-1.jpg ${WORKING_MAX_SIDE} ${STILL_FILL} 95`,
      'render 3x2 {"left":0,"top":0,"right":3,"bottom":2} {"left":0,"top":0,"right":3,"bottom":2}',
      'close',
      'delete cache://still/exif-1.jpg',
    ]);
    expect(written).toHaveLength(1);
    expect(parseStillOrientationResults(JSON.parse(written[0] ?? ''))).toEqual(results);
  });

  it('writes a failure as error, still closing the image', async () => {
    const { base, calls, written } = deps({ renderViewport: () => Promise.reject(new Error('ERR_IMAGE_RENDER')) });
    const results = await runStillOrientation({ platform: 'ios', appVariant: 'test' }, base);
    expect(results).toMatchObject({ platform: 'ios', error: 'ERR_IMAGE_RENDER', results: [] });
    expect(calls).toContain('close');
    expect(written).toHaveLength(1);
  });
});

// 005 golden-device share mode (research §12; tasks T073).
describe('runShareReferences', () => {
  const shareImage = shareImageModule as unknown as typeof import('../../modules/share-image/mock');
  const { fakeFs, FAKE_CACHE_ROOT } = jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system');

  function shareDeps(overrides: Partial<ShareReferenceDeps> = {}) {
    const calls: string[] = [];
    const written: string[] = [];
    const base: ShareReferenceDeps = {
      fixtureUri: (id) => Promise.resolve(`asset://${id}`),
      fixturePng: () => Promise.resolve(new Uint8Array(png)),
      workPath: (id) => `${FAKE_CACHE_ROOT}share-reference/${id}-work.jpg`,
      outPath: (id) => `${FAKE_CACHE_ROOT}share/reference-${id}.jpg`,
      prepareImage: (uri, path, opts) => {
        calls.push(`prepare ${uri} -> ${path} ${opts.maxSide}`);
        return Promise.resolve({ width: 64, height: 64 });
      },
      composeShare: (snapshot, dest) => composeShareFile(snapshot, dest),
      readFile: (path) => {
        const bytes = fakeFs.files.get(path);
        return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(`no ${path}`));
      },
      deleteFile: (path) => {
        calls.push(`delete ${path}`);
        fakeFs.files.delete(path);
      },
      writeResults: (json) => Promise.resolve(void written.push(json)),
      now: () => new Date('2026-01-01T00:00:00.000Z'),
      ...overrides,
    };
    return { base, calls, written };
  }

  beforeEach(() => {
    fakeFs.reset();
    shareImage.resetShareImageMock();
  });

  it('composes every reference case with the share module and writes each JPEG as base64 with its EXIF flag', async () => {
    const { base, calls, written } = shareDeps();
    const results = await runShareReferences({ platform: 'android', appVariant: 'test' }, base);
    expect(results.error).toBeNull();
    expect(results.results.map((r) => r.caseId)).toEqual(SHARE_REFERENCE_CASES.map((c) => c.id));
    for (const entry of results.results) {
      expect(entry.jpegBase64).toBe(Buffer.from(shareImage.MARKER_BYTES).toString('base64'));
      expect(entry.exif).toBe(false);
      expect(entry.width).toBeGreaterThan(0);
    }
    // The live case uses the decoded fixture as its frame; still cases the prepared working copy.
    const live = shareImage.composed.find((c) => c.composition.photo.kind === 'frame');
    expect(live?.frameRgba).toHaveLength(64 * 64 * 4);
    expect(calls.filter((c) => c.startsWith('prepare'))).toHaveLength(SHARE_REFERENCE_CASES.filter((c) => c.snapshot.source === 'still').length);
    expect(fakeFs.files.size).toBe(0);
    expect(parseShareReferenceResults(JSON.parse(written[0] ?? ''))).toEqual(results);
  });

  it('flags a JPEG with EXIF', async () => {
    const exifJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
    const { base } = shareDeps({ readFile: () => Promise.resolve(exifJpeg) });
    const results = await runShareReferences({ platform: 'ios', appVariant: 'test' }, base);
    expect(results.results.every((r) => r.exif)).toBe(true);
  });

  it('writes a failure as error', async () => {
    const { base, written } = shareDeps({ composeShare: () => Promise.reject(new Error('ERR_SHARE_RENDER')) });
    const results = await runShareReferences({ platform: 'android', appVariant: 'test' }, base);
    expect(results).toMatchObject({ error: 'ERR_SHARE_RENDER', results: [] });
    expect(written).toHaveLength(1);
  });
});
