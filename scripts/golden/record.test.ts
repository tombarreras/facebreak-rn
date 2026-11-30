import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ModelsLock } from '@facebreak/core';
import { parseReferenceFile } from '@facebreak/core';

import { fakeRepoFiles, writeGoldenInputs } from '../test-support/golden-files.ts';
import { result } from '../verify/test-support/fake-context.ts';
import type { RawRecorderOutput, Run } from './record.ts';
import { convertRecorderOutput, RECORDER_SOURCE, RECORDER_TARGET, recordGolden, writeRecording } from './record.ts';

const raw = JSON.parse(readFileSync(join(__dirname, '__fixtures__', 'raw-recorder-output.json'), 'utf8')) as RawRecorderOutput;
const jawLabels = raw.outputs[0]?.scores.map(([label]) => label) ?? [];

describe('golden:record conversion', () => {
  let root: string;
  let lock: ModelsLock;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-record-'));
    const written = writeGoldenInputs(root, fakeRepoFiles());
    // Give JawModel5 its real labels so the reference keys can be checked.
    lock = { ...written.lock, models: written.lock.models.map((m) => (m.name === 'JawModel5' ? { ...m, labels: jawLabels } : m)) };
    writeFileSync(join(root, 'golden', 'models.lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('writes golden/references/<level>/<Model>.json exactly as specified', () => {
    writeRecording(root, raw);
    const modelText = readFileSync(join(root, 'golden', 'references', 'model', 'JawModel5.json'), 'utf8');
    const model = parseReferenceFile(JSON.parse(modelText), jawLabels);
    expect(model).toMatchObject({
      version: 1,
      model: 'JawModel5',
      level: 'model',
      modelSha256: '1'.repeat(64),
      recordedAt: '2026-11-25T12:00:00Z',
      recorder: RECORDER_SOURCE,
      runtimeVersion: '2.7.0',
      device: 'sdk_gphone64_x86_64 (API 35)',
    });
    expect(model.outputs.map((o) => o.fixtureId)).toEqual(['jaw/model-01', 'jaw/model-02']);
    expect(Object.keys(model.outputs[0]?.scores ?? {})).toEqual(jawLabels);
    expect(modelText.endsWith('\n')).toBe(true);
    expect(modelText).toContain('\n  "outputs": [\n');

    const pipeline = parseReferenceFile(JSON.parse(readFileSync(join(root, 'golden', 'references', 'pipeline', 'JawModel5.json'), 'utf8')));
    expect(pipeline.outputs[1]).toEqual({ fixtureId: 'jaw/pipeline-02', inputSha256: null, faceFound: false, faceCount: 0, faceAreas: [], topLabels: [], scores: {} });
    // 009: the census is copied unchanged from the recorder output.
    expect(pipeline.outputs[0]).toMatchObject({ faceCount: 2, faceAreas: [40401, 9025] });
    expect(pipeline.outputs[0]?.topLabels).toHaveLength(1);
  });

  it('writes only pipeline references to golden/references/x86_64/ for the x86_64 set, leaving the lock alone', () => {
    const lockBefore = readFileSync(join(root, 'golden', 'models.lock.json'), 'utf8');
    const written = writeRecording(root, raw, 'x86_64');
    expect(written.map((r) => r.level)).toEqual(['pipeline']);
    expect(existsSync(join(root, 'golden', 'references', 'x86_64', 'pipeline', 'JawModel5.json'))).toBe(true);
    expect(existsSync(join(root, 'golden', 'references', 'x86_64', 'model'))).toBe(false);
    expect(existsSync(join(root, 'golden', 'references', 'pipeline'))).toBe(false);
    expect(readFileSync(join(root, 'golden', 'models.lock.json'), 'utf8')).toBe(lockBefore);
  });

  it('updates only the sha256 fields of golden/models.lock.json', () => {
    writeRecording(root, raw);
    const after = JSON.parse(readFileSync(join(root, 'golden', 'models.lock.json'), 'utf8')) as ModelsLock;
    const jaw = after.models.find((m) => m.name === 'JawModel5');
    expect(jaw?.sha256).toBe('1'.repeat(64));
    const withoutJawSha = (l: ModelsLock) => ({ ...l, models: l.models.map((m) => (m.name === 'JawModel5' ? { ...m, sha256: '' } : m)) });
    expect(withoutJawSha(after)).toEqual(withoutJawSha(lock));
  });

  it('rounds scores to 6 decimals and lists every tied top label', () => {
    const tied: RawRecorderOutput = {
      ...raw,
      outputs: [{ fixtureId: 'jaw/model-01', model: 'JawModel5', level: 'model', inputSha256: 'a'.repeat(64), faceFound: true, scores: jawLabels.map((l, i) => [l, i < 2 ? 0.50000049 : 0]) }],
    };
    const [reference] = convertRecorderOutput(tied, lock);
    expect(reference?.outputs[0]?.topLabels).toEqual(jawLabels.slice(0, 2));
    expect(reference?.outputs[0]?.scores[jawLabels[0] ?? '']).toBe(0.5);
  });
});

describe('recordGolden', () => {
  let root: string;
  let native: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-record-repo-'));
    native = mkdtempSync(join(tmpdir(), 'facebreak-native-'));
    const files = fakeRepoFiles();
    writeGoldenInputs(root, files);
    for (const [path, bytes] of files) {
      if (!path.startsWith('facebreak-rn-fixtures/')) continue;
      const out = join(root, 'fixtures', 'private', ...path.replace('facebreak-rn-fixtures/', '').split('/'));
      mkdirSync(join(out, '..'), { recursive: true });
      writeFileSync(out, bytes);
    }
    mkdirSync(join(root, 'tools', 'golden-recorder'), { recursive: true });
    writeFileSync(join(root, ...RECORDER_SOURCE.split('/')), '// recorder');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(native, { recursive: true, force: true });
  });

  it('copies the recorder in, runs only that class, and removes the copy even when the run fails', async () => {
    const target = join(native, ...RECORDER_TARGET);
    const calls: string[][] = [];
    let copiedDuringRun = false;
    const run: Run = (command, args) => {
      calls.push([command, ...args]);
      if (args[0] === ':app:connectedDebugAndroidTest') {
        copiedDuringRun = existsSync(target);
        return Promise.resolve(result({ exitCode: 1, tail: 'FAILURE: Build failed' }));
      }
      return Promise.resolve(result());
    };
    await expect(recordGolden({ repoRoot: root, nativeRoot: native, run, adb: 'adb', platform: 'linux', log: () => undefined })).rejects.toThrow(
      /connectedDebugAndroidTest failed/,
    );
    expect(copiedDuringRun).toBe(true);
    expect(existsSync(target)).toBe(false);
    const gradle = calls.find((c) => c[1] === ':app:connectedDebugAndroidTest');
    expect(gradle).toContain('-Pandroid.testInstrumentationRunnerArguments.class=com.thomasjbarrerasconsulting.faces.ml.GoldenReferenceRecorderTest');
  });

  it('pushes the fixtures, pulls the output and writes the references', async () => {
    const lockPath = join(root, 'golden', 'models.lock.json');
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as ModelsLock;
    writeFileSync(lockPath, JSON.stringify({ ...lock, models: lock.models.map((m) => (m.name === 'JawModel5' ? { ...m, labels: jawLabels } : m)) }));
    const run: Run = (_command, args) => Promise.resolve(result(args.includes('cat') ? { output: JSON.stringify(raw) } : {}));
    const references = await recordGolden({ repoRoot: root, nativeRoot: native, run, adb: 'adb', device: 'emulator-5554', platform: 'linux', log: () => undefined });
    expect(references.map((r) => `${r.level}/${r.model}`)).toEqual(['model/JawModel5', 'pipeline/JawModel5']);
    expect(existsSync(join(root, 'golden', 'references', 'model', 'JawModel5.json'))).toBe(true);
    expect(existsSync(join(native, ...RECORDER_TARGET))).toBe(false);
  });

  it('refuses to run when fixture files are missing', async () => {
    rmSync(join(root, 'fixtures', 'private'), { recursive: true, force: true });
    await expect(recordGolden({ repoRoot: root, nativeRoot: native, run: () => Promise.resolve(result()), log: () => undefined })).rejects.toThrow(/assets:fetch/);
  });
});
