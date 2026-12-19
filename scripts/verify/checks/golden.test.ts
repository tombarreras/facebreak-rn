import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { GoldenResults, ModelsLock, ReferenceFile, RgbaImage, ShareReferenceResults, StillOrientationResults } from '@facebreak/core';
import { bytesToHex, MODEL_NAMES, MODEL_SLUGS, SHARE_REFERENCE_CASES, STILL_ORIENTATION_FIXTURES, toCanonicalJson } from '@facebreak/core';
import sharp from 'sharp';

import { fakeRepoFiles, writeGoldenInputs } from '../../test-support/golden-files.ts';
import { fakeContext } from '../test-support/fake-context.ts';
import type { GoldenDriver } from './golden-device.ts';
import {
  createGoldenDeviceCheck,
  createShareReferenceCheck,
  createStillOrientationCheck,
  GOLDEN_BUDGET_MS,
  hostUpright,
  SHARE_BUDGET_MS,
  SHARE_RESULTS_FILE,
  shareReferencePath,
  STILL_BUDGET_MS,
} from './golden-device.ts';
import { goldenPreflight, measureStill, stillFindings } from './golden-preflight.ts';

const SCORES = { A: 0.25, B: 0.75 };

function writeReferences(root: string, lock: ModelsLock, mutate: (r: ReferenceFile) => ReferenceFile = (r) => r, set?: string) {
  for (const model of lock.models) {
    const reference: ReferenceFile = {
      version: 1,
      model: model.name,
      level: 'model',
      modelSha256: model.sha256,
      recordedAt: '2026-11-25T00:00:00Z',
      recorder: 'tools/golden-recorder/GoldenReferenceRecorderTest.kt',
      runtimeVersion: '2.7.0',
      device: 'emulator',
      outputs: [1, 2, 3, 4, 5].map((i) => ({
        fixtureId: `${MODEL_SLUGS[model.name]}/model-0${i}`,
        inputSha256: 'b'.repeat(64),
        faceFound: true,
        topLabels: ['B'],
        scores: SCORES,
      })),
    };
    const dir = join(root, 'golden', 'references', ...(set ? [set] : []), 'model');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${model.name}.json`), toCanonicalJson('reference', mutate(reference)));
  }
}

function results(lock: ModelsLock, overrides: Partial<GoldenResults> = {}, scores: Record<string, number> = SCORES): GoldenResults {
  return {
    version: 1,
    platform: 'android',
    appVariant: 'test',
    runtime: 'react-native-fast-tflite 3.0.1',
    startedAt: '2026-11-25T00:00:00Z',
    finishedAt: '2026-11-25T00:01:00Z',
    error: null,
    results: lock.models.flatMap((m) =>
      [1, 2, 3, 4, 5].map((i) => ({
        fixtureId: `${MODEL_SLUGS[m.name]}/model-0${i}`,
        model: m.name,
        level: 'model' as const,
        modelSha256: m.sha256,
        inputSha256: 'b'.repeat(64),
        faceFound: true,
        topLabels: Object.keys(scores).filter((k) => scores[k] === Math.max(...Object.values(scores))),
        scores,
        durationMs: 10,
      })),
    ),
    ...overrides,
  };
}

describe('golden-preflight check', () => {
  let root: string;
  let lock: ModelsLock;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-gp-'));
    const files = fakeRepoFiles();
    lock = writeGoldenInputs(root, files).lock;
    for (const [path, bytes] of files) {
      const out = path.startsWith('facebreak-rn-fixtures/')
        ? join(root, 'fixtures', 'private', ...path.replace('facebreak-rn-fixtures/', '').split('/'))
        : join(root, 'assets', 'models', path);
      mkdirSync(join(out, '..'), { recursive: true });
      writeFileSync(out, bytes);
    }
    writeReferences(root, lock);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('passes when everything is present and current', async () => {
    const ctx = fakeContext({ id: 'golden-preflight', repoRoot: root });
    // The fake repo has model-level fixtures only; the census rules are covered by the next test.
    expect(await goldenPreflight(ctx, { runParity: false, censusRules: false })).toEqual({ status: 'pass' });
  });

  // 009 FR-022 and the census rules (contracts/golden-amendments.md).
  it('fails an unapproved fixture, and applies the census rules only when switched on', async () => {
    const ctx = fakeContext({ id: 'golden-preflight', repoRoot: root });
    expect(await goldenPreflight(ctx, { runParity: false, censusRules: false })).toEqual({ status: 'pass' });
    expect((await goldenPreflight(ctx, { runParity: false, censusRules: true })).status).toBe('fail');
    const path = join(root, 'golden', 'fixtures.manifest.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    writeFileSync(path, JSON.stringify({ ...manifest, approvedBy: null }));
    expect((await goldenPreflight(ctx, { runParity: false, censusRules: false })).reason).toMatch(/ has no approver/);
  });

  it('turns a missing model into fail with the fetch fix message', async () => {
    rmSync(join(root, 'assets', 'models', 'JawModel5.tflite'));
    const outcome = await goldenPreflight(fakeContext({ id: 'golden-preflight', repoRoot: root }), { runParity: false });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('assets/models/JawModel5.tflite is missing; models unavailable: run npm run assets:fetch');
  });

  it('turns a stale reference into fail with the golden:record fix', async () => {
    writeReferences(root, lock, (r) => (r.model === 'AgeModel5' ? { ...r, modelSha256: '0'.repeat(64) } : r));
    const outcome = await goldenPreflight(fakeContext({ id: 'golden-preflight', repoRoot: root }), { runParity: false });
    expect(outcome.reason).toContain('npm run golden:record');
  });

  it('runs the input parity tests (golden Jest project) and fails with the first failing test', async () => {
    const ctx = fakeContext({
      id: 'golden-preflight',
      repoRoot: root,
      answer: ({ args, options }) => {
        expect(args).toEqual(expect.arrayContaining(['--selectProjects', 'golden']));
        const dir = options.env?.JEST_JUNIT_OUTPUT_DIR ?? '';
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'jest.xml'), '<testcase classname="input tensor parity" name="jaw/model-01 matches" file="tests/golden/input-parity.test.ts"><failure>Error: expected abc</failure></testcase>');
        return { exitCode: 1 };
      },
    });
    const outcome = await goldenPreflight(ctx, { censusRules: false });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('input parity: input tensor parity > jaw/model-01 matches');
  });
});

describe('golden-android check', () => {
  let root: string;
  let lock: ModelsLock;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-gd-'));
    lock = writeGoldenInputs(root, fakeRepoFiles()).lock;
    writeReferences(root, lock);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function driver(answers: (string | undefined)[], calls: string[] = []): GoldenDriver {
    return {
      prepare: () => {
        calls.push('prepare');
        return Promise.resolve();
      },
      clearResults: () => {
        calls.push('clear');
        return Promise.resolve();
      },
      launchGolden: (args) => {
        calls.push(`launch ${JSON.stringify(args)}`);
        return Promise.resolve();
      },
      readResults: () => Promise.resolve(answers.length > 1 ? answers.shift() : answers[0]),
    };
  }

  function check(d: GoldenDriver, clock = { t: 0 }) {
    return createGoldenDeviceCheck('android', () => d, {
      sleep: (ms) => {
        clock.t += ms;
        return Promise.resolve();
      },
      now: () => clock.t,
    });
  }

  it('launches with mode=golden, polls for the results, compares and writes the reports', async () => {
    const calls: string[] = [];
    const ctx = fakeContext({ id: 'golden-android', repoRoot: root });
    const outcome = await check(driver([undefined, undefined, JSON.stringify(results(lock))], calls))(ctx);
    expect(outcome).toEqual({ status: 'pass', details: ['artifacts/golden/android/report.md'] });
    expect(calls).toEqual(['prepare', 'clear', 'launch {"mode":"golden","goldenLevel":"all"}']);
    const out = join(root, 'artifacts', 'golden', 'android');
    expect(JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'))).toMatchObject({ platform: 'android' });
    expect(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))).toMatchObject({ passed: true, levels: { model: { total: 70, passed: 70 } } });
    expect(readFileSync(join(out, 'report.md'), 'utf8')).toContain('Result: PASS');
  });

  describe('reference sets', () => {
    const X86_SCORES = { A: 0.4, B: 0.6 };
    const x86 = (r: ReferenceFile): ReferenceFile => ({ ...r, outputs: r.outputs.map((o) => ({ ...o, scores: X86_SCORES })) });
    const withAbi = (abi: string | undefined, text: string): GoldenDriver => ({ ...driver([text]), abi: () => Promise.resolve(abi) });

    it('compares an x86_64 device with the x86_64 references when they are committed', async () => {
      writeReferences(root, lock, x86, 'x86_64');
      const ctx = fakeContext({ id: 'golden-android', repoRoot: root });
      const outcome = await check(withAbi('x86_64', JSON.stringify(results(lock, {}, X86_SCORES))))(ctx);
      expect(outcome.status).toBe('pass');
      const failing = await check(withAbi('x86_64', JSON.stringify(results(lock))))(ctx);
      expect(failing.status).toBe('fail');
    });

    it('uses a default file wherever the x86_64 set has no file for that model and level', async () => {
      writeReferences(root, { ...lock, models: lock.models.slice(0, 1) }, x86, 'x86_64');
      const first = lock.models[0]?.name;
      const mixed = results(lock);
      const text = JSON.stringify({ ...mixed, results: mixed.results.map((r) => (r.model === first ? { ...r, scores: X86_SCORES } : r)) });
      const outcome = await check(withAbi('x86_64', text))(fakeContext({ id: 'golden-android', repoRoot: root }));
      expect(outcome.status).toBe('pass');
    });

    it('compares an arm64 device with the default references even when an x86_64 set exists', async () => {
      writeReferences(root, lock, x86, 'x86_64');
      const outcome = await check(withAbi('arm64-v8a', JSON.stringify(results(lock))))(fakeContext({ id: 'golden-android', repoRoot: root }));
      expect(outcome.status).toBe('pass');
    });

    it('falls back to the default references on an x86_64 device without an x86_64 set', async () => {
      const outcome = await check(withAbi('x86_64', JSON.stringify(results(lock))))(fakeContext({ id: 'golden-android', repoRoot: root }));
      expect(outcome.status).toBe('pass');
    });

    it('fails before launching when the x86_64 set leaves out manifest fixtures, naming the set', async () => {
      writeReferences(root, lock, (r) => ({ ...x86(r), outputs: r.outputs.slice(1) }), 'x86_64');
      const calls: string[] = [];
      const outcome = await check(driver([undefined], calls))(fakeContext({ id: 'golden-android', repoRoot: root }));
      expect(outcome.status).toBe('fail');
      expect(outcome.reason?.startsWith('[x86_64 references] ')).toBe(true);
      expect(calls).toEqual([]);
    });

    it('makes golden-preflight check the x86_64 set too', async () => {
      writeReferences(root, lock, (r) => ({ ...x86(r), modelSha256: 'c'.repeat(64) }), 'x86_64');
      const outcome = await goldenPreflight(fakeContext({ id: 'golden-preflight', repoRoot: root }), { runParity: false });
      expect(outcome.status).toBe('fail');
      expect(readFileSync(join(root, 'artifacts', 'verify', 'golden-preflight.log'), 'utf8')).toContain('[x86_64 references]');
    });
  });

  it('keeps polling while golden-results.json is still being written (counted run 49910562128, 010 A-46)', async () => {
    const full = JSON.stringify(results(lock));
    const outcome = await check(driver([full.slice(0, 200), full.slice(0, 4000), full]))(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('pass');
  });

  it('fails as invalid when the file still does not parse at the deadline', async () => {
    const clock = { t: 0 };
    const outcome = await check(driver(['{"platform": "andr']), clock)(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('golden-results.json is invalid');
    expect(clock.t).toBeGreaterThanOrEqual(GOLDEN_BUDGET_MS);
  });

  it('fails when the results do not arrive within the 10-minute budget', async () => {
    const clock = { t: 0 };
    const outcome = await check(driver([undefined]), clock)(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('timed out after 10m');
    expect(clock.t).toBeGreaterThanOrEqual(GOLDEN_BUDGET_MS);
  });

  it('fails when golden-results.json has a non-null error', async () => {
    const text = JSON.stringify(results(lock, { error: 'model JawModel5 failed to load', results: [] }));
    const outcome = await check(driver([text]))(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('run-error  model JawModel5 failed to load');
  });

  it('makes the first FAIL line the row reason', async () => {
    const text = JSON.stringify(results(lock, {}, { A: 0.3, B: 0.7 }));
    const outcome = await check(driver([text]))(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/^AgeModel5 {2}age\/model-01 {2}model {2}score-out-of-tolerance {2}B 0.700000 vs 0.750000 \(\|diff\| 0\.050000 > 0\.02\) \(\+69 more\)$/);
    expect(readFileSync(join(root, 'artifacts', 'golden', 'android', 'report.md'), 'utf8').split('\n')[0]).toMatch(/^FAIL {2}AgeModel5/);
  });

  it('fails when the device step fails, naming it', async () => {
    const d = { ...driver([undefined]), prepare: () => Promise.reject(new Error('install: timed out after 2m')) };
    const outcome = await check(d)(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome).toEqual({ status: 'fail', reason: 'install: timed out after 2m' });
  });

  it('fails before launching when a reference leaves out manifest fixtures', async () => {
    writeReferences(root, lock, (r) => (r.model === 'JawModel5' ? { ...r, outputs: r.outputs.slice(0, 2) } : r));
    const calls: string[] = [];
    const outcome = await check(driver([JSON.stringify(results(lock))], calls))(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('golden/references/model/JawModel5.json has no output for manifest fixture jaw/model-03');
    expect(calls).toEqual([]);
  });

  it('fails when the manifest lists pipeline fixtures but no pipeline reference exists', async () => {
    const manifestPath = join(root, 'golden', 'fixtures.manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { fixtures: Record<string, unknown>[] };
    const first = manifest.fixtures.find((f) => f.id === 'jaw/model-01') ?? {};
    manifest.fixtures.push({ ...first, id: 'jaw/pipeline-01', level: 'pipeline', file: 'jaw/pipeline-01.png' });
    manifest.fixtures.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const outcome = await check(driver([JSON.stringify(results(lock))]))(fakeContext({ id: 'golden-android', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('golden/references/pipeline/JawModel5.json is missing');
  });

  it('covers all 14 models', () => {
    expect(lock.models.map((m) => m.name)).toEqual([...MODEL_NAMES]);
  });
});

describe('golden-ios check (research A-13 fallback)', () => {
  let root: string;
  let lock: ModelsLock;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-gi-'));
    lock = writeGoldenInputs(root, fakeRepoFiles()).lock;
    writeReferences(root, lock);
    // One pipeline-level reference that the simulator cannot run.
    const dir = join(root, 'golden', 'references', 'pipeline');
    mkdirSync(dir, { recursive: true });
    const jaw = lock.models.find((m) => m.name === 'JawModel5');
    writeFileSync(
      join(dir, 'JawModel5.json'),
      toCanonicalJson('reference', {
        version: 1,
        model: 'JawModel5',
        level: 'pipeline',
        modelSha256: jaw?.sha256 ?? '',
        recordedAt: '2026-11-25T00:00:00Z',
        recorder: 'tools/golden-recorder/GoldenReferenceRecorderTest.kt',
        runtimeVersion: '2.7.0',
        device: 'emulator',
        outputs: [{ fixtureId: 'jaw/pipeline-01', inputSha256: 'c'.repeat(64), faceFound: true, topLabels: ['B'], scores: SCORES }],
      }),
    );
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const iosDriver = (text: string): GoldenDriver => ({
    prepare: () => Promise.resolve(),
    clearResults: () => Promise.resolve(),
    launchGolden: () => Promise.resolve(),
    readResults: () => Promise.resolve(text),
  });

  it('reports the pipeline level as not run (detector unavailable), never pass, and lets the model level decide', async () => {
    const text = JSON.stringify(results(lock, { platform: 'ios', error: 'detector unavailable on iOS simulator: no arm64 slice' }));
    const outcome = await createGoldenDeviceCheck('ios', () => iosDriver(text))(fakeContext({ id: 'golden-ios', repoRoot: root }));
    expect(outcome).toEqual({
      status: 'pass',
      reason: 'pipeline level not run (detector unavailable on iOS simulator: no arm64 slice)',
      details: ['artifacts/golden/ios/report.md'],
    });
    const report = readFileSync(join(root, 'artifacts', 'golden', 'ios', 'report.md'), 'utf8');
    expect(report.split('\n')[0]).toBe('NOT RUN  pipeline level: detector unavailable on iOS simulator: no arm64 slice');
    expect(report).not.toContain('| pass | JawModel5 | jaw/pipeline-01');
  });

  it('still fails on a model-level failure when the pipeline level could not run', async () => {
    const text = JSON.stringify(results(lock, { platform: 'ios', error: 'detector unavailable on iOS simulator: x' }, { A: 0.4, B: 0.6 }));
    const outcome = await createGoldenDeviceCheck('ios', () => iosDriver(text))(fakeContext({ id: 'golden-ios', repoRoot: root }));
    expect(outcome.status).toBe('fail');
  });

  it('fails the pipeline level on iOS when the detector works but finds no result', async () => {
    const text = JSON.stringify(results(lock, { platform: 'ios' }));
    const outcome = await createGoldenDeviceCheck('ios', () => iosDriver(text))(fakeContext({ id: 'golden-ios', repoRoot: root }));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('JawModel5  jaw/pipeline-01  pipeline  missing-result');
  });

  it('compares iOS with the ios reference set, whose files override the default pipeline references', async () => {
    const jaw = lock.models.find((m) => m.name === 'JawModel5');
    const dir = join(root, 'golden', 'references', 'ios', 'pipeline');
    mkdirSync(dir, { recursive: true });
    const iosScores = { A: 0.6, B: 0.4 };
    writeFileSync(join(dir, 'JawModel5.json'), toCanonicalJson('reference', {
      version: 1, model: 'JawModel5', level: 'pipeline', modelSha256: jaw?.sha256 ?? '', recordedAt: '2026-11-29T00:00:00Z',
      recorder: 'scripts/golden/record-from-results.ts', runtimeVersion: 'react-native-fast-tflite 3.0.1', device: 'iPhone 17 Pro (iOS 26.5)',
      outputs: [{ fixtureId: 'jaw/pipeline-01', inputSha256: 'd'.repeat(64), faceFound: true, topLabels: ['A'], scores: iosScores }],
    }));
    const base = results(lock, { platform: 'ios' });
    const pipeline = { ...base.results[0]!, fixtureId: 'jaw/pipeline-01', model: 'JawModel5' as const, level: 'pipeline' as const, modelSha256: jaw?.sha256 ?? '', inputSha256: 'd'.repeat(64), topLabels: ['A'], scores: iosScores };
    const text = JSON.stringify({ ...base, results: [...base.results, pipeline] });
    const outcome = await createGoldenDeviceCheck('ios', () => iosDriver(text))(fakeContext({ id: 'golden-ios', repoRoot: root }));
    expect(outcome.status).toBe('pass');
  });
});


describe('still-image measurement (009 FR-028, R-11)', () => {
  it('measures EXIF orientation, pixels, alpha and decodability with sharp', async () => {
    const jpeg = await sharp({ create: { width: 30, height: 20, channels: 3, background: { r: 1, g: 2, b: 3 } } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(await measureStill(jpeg)).toEqual({ decodable: true, orientation: 6, pixels: 600, alpha: false });
    const png = await sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0 } } }).png().toBuffer();
    expect(await measureStill(png)).toMatchObject({ decodable: true, alpha: true });
    expect(await measureStill(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).toEqual({ decodable: false });
  });

  it('checks every committed synthetic still', async () => {
    const root = resolve(__dirname, '..', '..', '..');
    const manifest = { version: 1, dataset: 'x', selectedAt: '2026-11-30T00:00:00Z', approvedBy: 'tombarreras', privateSource: { repo: 'o/r', path: 'p' }, fixtures: [] } as const;
    expect(await stillFindings(root, { manifest, referenceSets: {} }, true)).toEqual([]);
  });
});

// T083 / review finding: `faces` comes from the census of the `sharesFileWith` pipeline fixture,
// on every reference set.
describe('still faces from the census of the shared pipeline fixture (009 FR-027, FR-028)', () => {
  type Inputs = Parameters<typeof stillFindings>[1];
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-still-'));
    // The faces branch never decodes the file; it only has to exist.
    mkdirSync(join(root, 'fixtures', 'private', 'gender', 'pipeline'), { recursive: true });
    writeFileSync(join(root, 'fixtures', 'private', 'gender', 'pipeline', 'two.jpg'), 'x');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const manifest = {
    version: 1, dataset: 'x', selectedAt: '2026-11-30T00:00:00Z', approvedBy: 'tombarreras', privateSource: { repo: 'o/r', path: 'p' },
    fixtures: [{ id: 'still/two-faces', level: 'still', file: 'gender/pipeline/two.jpg', sha256: 'a'.repeat(64), property: { faces: 2 }, purpose: 'two faces', sharesFileWith: 'gender/pipeline-04' }],
  };
  const row = (fixtureId: string, census: { faceCount?: number }) => ({ fixtureId, inputSha256: 'b'.repeat(64), faceFound: true, topLabels: ['A'], scores: { A: 0.9, B: 0.1 }, ...census });
  const set = (...rows: ReturnType<typeof row>[]) => [
    { version: 1, model: 'GenderModel2', level: 'model', outputs: [row('gender/pipeline-04', { faceCount: 9 })] },
    { version: 1, model: 'GenderModel2', level: 'pipeline', outputs: [row('gender/pipeline-01', { faceCount: 1 }), ...rows] },
  ];
  const run = (referenceSets: Record<string, unknown>, censusRules = true) => stillFindings(root, { manifest, referenceSets } as unknown as Inputs, censusRules);

  it('passes when every reference set counts the declared faces for the shared fixture (model-level rows ignored)', async () => {
    expect(await run({ default: set(row('gender/pipeline-04', { faceCount: 2 })), x86_64: set(row('gender/pipeline-04', { faceCount: 2 })) })).toEqual([]);
  });

  it('fails naming the disagreeing count when one reference set finds a different number of faces', async () => {
    expect(await run({ default: set(row('gender/pipeline-04', { faceCount: 2 })), x86_64: set(row('gender/pipeline-04', { faceCount: 1 })) })).toEqual([
      { reason: 'still-property', subject: 'still/two-faces', message: 'still/two-faces: expected 2 faces, found 1 faces' },
    ]);
  });

  it('fails with "no face census" when a reference set has no census for the shared fixture', async () => {
    const expected = [{ reason: 'still-property', subject: 'still/two-faces', message: 'still/two-faces: expected 2 faces, found no face census' }];
    expect(await run({ default: set(row('gender/pipeline-04', { faceCount: 2 })), ios: set(row('gender/pipeline-04', {})) })).toEqual(expected);
    expect(await run({ default: set() })).toEqual(expected);
  });

  it('skips the faces property while the census rules are off', async () => {
    expect(await run({ default: set(row('gender/pipeline-04', { faceCount: 1 })) }, false)).toEqual([]);
  });
});

// 004 SC-005 device part (tasks T085): golden-device still mode.
describe('golden-still check (golden-device still mode)', () => {
  const repoRoot = resolve(__dirname, '..', '..', '..');
  let root: string;
  let upright: Map<string, RgbaImage>;
  beforeAll(async () => {
    upright = new Map();
    for (const id of STILL_ORIENTATION_FIXTURES) upright.set(id, await hostUpright(repoRoot, id));
  });
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-gs-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const image = (id: string): RgbaImage => {
    const found = upright.get(id);
    if (!found) throw new Error(id);
    return found;
  };
  const entry = (id: string, pixels: RgbaImage = image(id)) => ({ fixtureId: id, width: pixels.width, height: pixels.height, rgbaHex: bytesToHex(pixels.data) });
  const deviceResults = (overrides: Partial<StillOrientationResults> = {}): StillOrientationResults => ({
    version: 1,
    kind: 'still-orientation',
    platform: 'android',
    appVariant: 'test',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    error: null,
    results: STILL_ORIENTATION_FIXTURES.map((id) => entry(id)),
    ...overrides,
  });

  function run(answers: (string | undefined)[], calls: string[] = []) {
    const clock = { t: 0 };
    const driver: GoldenDriver = {
      prepare: () => Promise.resolve(void calls.push('prepare')),
      clearResults: () => Promise.resolve(void calls.push('clear')),
      launchGolden: (args) => Promise.resolve(void calls.push(`launch ${JSON.stringify(args)}`)),
      readResults: () => Promise.resolve(answers.length > 1 ? answers.shift() : answers[0]),
    };
    const check = createStillOrientationCheck('android', () => driver, {
      sleep: (ms) => {
        clock.t += ms;
        return Promise.resolve();
      },
      now: () => clock.t,
      reference: (_root, id) => Promise.resolve(image(id)),
    });
    return check(fakeContext({ id: 'golden-still-android', repoRoot: root }));
  }

  it('launches with goldenLevel=still, waits for the results and passes upright working copies', async () => {
    const calls: string[] = [];
    const outcome = await run([undefined, '{"partial', JSON.stringify(deviceResults())], calls);
    expect(outcome).toEqual({ status: 'pass', details: ['artifacts/golden/android-still/report.md', 'artifacts/golden/android-still/results.json'] });
    expect(calls).toEqual(['prepare', 'clear', 'launch {"mode":"golden","goldenLevel":"still"}']);
    const report = readFileSync(join(root, 'artifacts', 'golden', 'android-still', 'report.md'), 'utf8');
    for (const id of STILL_ORIENTATION_FIXTURES) expect(report).toContain(`PASS  ${id}: `);
  });

  it('fails a working copy that is not upright, naming the fixture', async () => {
    const results = deviceResults();
    const wrong = results.results.map((r) => (r.fixtureId === 'still/exif-6' ? entry('still/exif-6', image('still/exif-8')) : r));
    const outcome = await run([JSON.stringify({ ...results, results: wrong })]);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/^still\/exif-6: 32x48, max channel difference \d+ \(limit 24\)$/);
  });

  it('fails a working copy with the wrong upright size, and a missing one', async () => {
    const results = deviceResults();
    const sideways = results.results.map((r) => (r.fixtureId === 'still/exif-5' ? entry('still/exif-5', image('still/exif-1')) : r)).filter((r) => r.fixtureId !== 'still/exif-7');
    const outcome = await run([JSON.stringify({ ...results, results: sideways })]);
    expect(outcome).toMatchObject({ status: 'fail', reason: 'still/exif-5: device 48x32, expected 32x48 upright (+1 more)' });
    const report = readFileSync(join(root, 'artifacts', 'golden', 'android-still', 'report.md'), 'utf8');
    expect(report).toContain('FAIL  still/exif-7: missing from the device results');
  });

  it('fails when the device run reports an error, writes a model golden file, or never finishes', async () => {
    await expect(run([JSON.stringify(deviceResults({ error: 'ERR_IMAGE_DECODE' }))])).resolves.toMatchObject({ status: 'fail', reason: 'the device run failed: ERR_IMAGE_DECODE' });
    await expect(run([JSON.stringify({ version: 1, platform: 'android', results: [] })])).resolves.toMatchObject({ status: 'fail', reason: expect.stringMatching(/not a still-orientation result/) as unknown });
    await expect(run([undefined])).resolves.toMatchObject({ status: 'fail', reason: `still orientation run timed out after ${STILL_BUDGET_MS / 60_000}m (no golden-results.json on android)` });
  });

  it('the host reference is the EXIF-aware upright decode', () => {
    expect([image('still/exif-1').width, image('still/exif-1').height]).toEqual([48, 32]);
    expect([image('still/exif-6').width, image('still/exif-6').height]).toEqual([32, 48]);
  });
});

// 005 contracts/test-launch.md § Verify additions; research §12 (tasks T075).
describe('golden-share check (golden-device share mode)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-gsh-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const W = 40;
  const H = 30;
  const grey = (value: number): RgbaImage => ({ width: W, height: H, data: new Uint8Array(W * H * 4).fill(value).map((v, i) => (i % 4 === 3 ? 255 : v)) });
  async function jpegOf(image: RgbaImage, exif = false): Promise<string> {
    let pipeline = sharp(Buffer.from(image.data), { raw: { width: image.width, height: image.height, channels: 4 } }).jpeg({ quality: 100 });
    if (exif) pipeline = pipeline.withMetadata({ exif: { IFD0: { Copyright: 'x' } } });
    return (await pipeline.toBuffer()).toString('base64');
  }
  async function deviceResults(overrides: { exifCase?: string; drop?: string; big?: string } = {}): Promise<ShareReferenceResults> {
    const results = [];
    for (const c of SHARE_REFERENCE_CASES) {
      if (c.id === overrides.drop) continue;
      const image = c.id === overrides.big ? { width: W + 2, height: H, data: new Uint8Array((W + 2) * H * 4).fill(128) } : grey(128);
      results.push({ caseId: c.id, width: image.width, height: image.height, jpegBase64: await jpegOf(image, c.id === overrides.exifCase), exif: false });
    }
    return { version: 1, kind: 'share-reference', platform: 'android', appVariant: 'test', startedAt: 'a', finishedAt: 'b', error: null, results };
  }

  function run(answers: (string | undefined)[], reference: (caseId: string) => RgbaImage | undefined, calls: string[] = []) {
    const clock = { t: 0 };
    const driver: GoldenDriver = {
      prepare: () => Promise.resolve(void calls.push('prepare')),
      clearResults: () => Promise.resolve(void calls.push('clear')),
      launchGolden: (args) => Promise.resolve(void calls.push(`launch ${JSON.stringify(args)}`)),
      readResults: () => Promise.resolve(answers.length > 1 ? answers.shift() : answers[0]),
    };
    const check = createShareReferenceCheck('android', () => driver, {
      sleep: (ms) => {
        clock.t += ms;
        return Promise.resolve();
      },
      now: () => clock.t,
      reference: (_root, _platform, caseId) => Promise.resolve(reference(caseId)),
    });
    return check(fakeContext({ id: 'golden-share-android', repoRoot: root }));
  }

  it('launches with goldenLevel=share and passes matching images, keeping the JPEGs and results for recording', async () => {
    const calls: string[] = [];
    const outcome = await run([undefined, JSON.stringify(await deviceResults())], () => grey(130), calls);
    expect(outcome).toEqual({ status: 'pass', details: ['artifacts/golden/android/share/report.md', `artifacts/golden/android/share/${SHARE_RESULTS_FILE}`] });
    expect(calls).toEqual(['prepare', 'clear', 'launch {"mode":"golden","goldenLevel":"share"}']);
    const report = readFileSync(join(root, 'artifacts', 'golden', 'android', 'share', 'report.md'), 'utf8');
    for (const c of SHARE_REFERENCE_CASES) {
      expect(report).toContain(`PASS  ${c.id}: `);
      expect(readFileSync(join(root, 'artifacts', 'golden', 'android', 'share', `${c.id}.jpg`)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    }
  });

  it('fails a case with no reference, naming it (the bootstrap run)', async () => {
    const outcome = await run([JSON.stringify(await deviceResults())], () => undefined);
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/^still-fit: no reference for still-fit .*\(\+5 more\)$/);
  });

  it('fails a dimension mismatch and more than 1 % of pixels differing by more than 24', async () => {
    const big = await run([JSON.stringify(await deviceResults({ big: 'rtl' }))], () => grey(128));
    expect(big).toMatchObject({ status: 'fail', reason: 'rtl: size 42x30, expected 40x30' });
    const off = await run([JSON.stringify(await deviceResults())], () => grey(160));
    expect(off.status).toBe('fail');
    expect(off.reason).toMatch(/^still-fit: 100\.00 % of pixels differ by more than 24/);
  });

  it('fails a JPEG with EXIF, whatever the device flag says (FR-017)', async () => {
    const outcome = await run([JSON.stringify(await deviceResults({ exifCase: 'ancestry' }))], () => grey(128));
    expect(outcome).toMatchObject({ status: 'fail', reason: 'ancestry: the shared JPEG carries EXIF/GPS/XMP metadata (FR-017)' });
    const flagged = await deviceResults();
    const withFlag = { ...flagged, results: flagged.results.map((r) => (r.caseId === 'still-fit' ? { ...r, exif: true } : r)) };
    await expect(run([JSON.stringify(withFlag)], () => grey(128))).resolves.toMatchObject({ status: 'fail', reason: expect.stringMatching(/^still-fit: the shared JPEG carries EXIF/) as unknown });
  });

  it('fails a missing case, a device error, a wrong results file or a timeout', async () => {
    await expect(run([JSON.stringify(await deviceResults({ drop: 'long-result' }))], () => grey(128))).resolves.toMatchObject({ status: 'fail', reason: 'long-result: missing from the device results' });
    const failed = { ...(await deviceResults()), error: 'ERR_SHARE_RENDER', results: [] };
    await expect(run([JSON.stringify(failed)], () => grey(128))).resolves.toMatchObject({ status: 'fail', reason: 'the device run failed: ERR_SHARE_RENDER' });
    await expect(run([JSON.stringify({ version: 1, kind: 'still-orientation' })], () => grey(128))).resolves.toMatchObject({ status: 'fail', reason: expect.stringMatching(/not a share-reference result/) as unknown });
    await expect(run([undefined], () => grey(128))).resolves.toMatchObject({ status: 'fail', reason: `share reference run timed out after ${SHARE_BUDGET_MS / 60_000}m (no golden-results.json on android)` });
  });

  it('reads committed references from golden/references/share/<platform>/<case>.png', () => {
    expect(shareReferencePath('/repo', 'ios', 'rtl').replace(/\\/g, '/')).toBe('/repo/golden/references/share/ios/rtl.png');
  });
});
