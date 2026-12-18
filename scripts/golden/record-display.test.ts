import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { DisplayCasesFile } from '@facebreak/core';
import { CATALOGUE, parseDisplayCases, parseDisplayOutputs } from '@facebreak/core';

import { result } from '../verify/test-support/fake-context.ts';
import type { Run } from './record.ts';
import type { RawDisplayOutput } from './record-display.ts';
import { convertDisplayOutput, DISPLAY_RECORDER_CLASS, DISPLAY_RECORDER_TARGET, recordDisplay, withAndroidResources } from './record-display.ts';

const repoRoot = resolve(__dirname, '..', '..');
const COMMIT = 'c'.repeat(40);
// A small but complete case list: one case per classifier from the committed file.
const committed = parseDisplayCases(JSON.parse(readFileSync(join(repoRoot, 'golden', 'display', 'cases.json'), 'utf8')));
const firstIds = new Set(CATALOGUE.map((c) => committed.cases.find((x) => x.classifier === c.id)?.id));
const cases: DisplayCasesFile = { ...committed, cases: committed.cases.filter((c) => firstIds.has(c.id)) };
const rawFor = (file: DisplayCasesFile, overrides: Partial<RawDisplayOutput> = {}): RawDisplayOutput => ({
  jdk: '17.0.21',
  recordedAt: '2026-12-18T00:00:00Z',
  errors: 0,
  outputs: file.cases.map((c) => ({ id: c.id, classifier: c.classifier, locale: c.locale, form: c.form, nativeLines: [`${c.id} ${c.locale}`] })),
  ...overrides,
});

describe('convertDisplayOutput', () => {
  it('writes one canonical file per classifier, one output per case, with the native commit and JDK', () => {
    const files = convertDisplayOutput(rawFor(cases), cases, COMMIT);
    expect(files.map((f) => f.classifier)).toEqual(CATALOGUE.map((c) => c.id));
    for (const f of files) {
      expect(f.native).toEqual({ repo: 'tombarreras/facebreak', commit: COMMIT });
      expect(f.jdk).toBe('17.0.21');
      expect(f.outputs).toHaveLength(cases.cases.filter((c) => c.classifier === f.classifier).length);
      expect(() => parseDisplayOutputs(f, cases.cases)).not.toThrow();
    }
  });

  it('fails when the raw output misses a case or reports a native error', () => {
    expect(() => convertDisplayOutput(rawFor(cases, { outputs: rawFor(cases).outputs.slice(1) }), cases, COMMIT)).toThrow('has no line for');
    const failing = rawFor(cases);
    expect(() => convertDisplayOutput({ ...failing, errors: 1, outputs: failing.outputs.map((o, i) => (i === 0 ? { ...o, error: 'boom' } : o)) }, cases, COMMIT)).toThrow('failed on 1 cases');
  });
});

describe('withAndroidResources', () => {
  it('turns on includeAndroidResources once', () => {
    const gradle = 'android {\n    testOptions {\n        unitTests.all {\n            useJUnitPlatform()\n        }\n    }\n}\n';
    const patched = withAndroidResources(gradle);
    expect(patched).toContain('        unitTests.includeAndroidResources = true\n        unitTests.all {');
    expect(withAndroidResources(patched)).toBe(patched);
    expect(() => withAndroidResources('android {}')).toThrow('testOptions');
  });
});

describe('recordDisplay with an injected runner (003 T058)', () => {
  let root: string;
  let native: string;
  let temp: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-rd-repo-'));
    native = mkdtempSync(join(tmpdir(), 'facebreak-rd-native-'));
    temp = mkdtempSync(join(tmpdir(), 'facebreak-rd-temp-'));
    mkdirSync(join(root, 'golden', 'display'), { recursive: true });
    writeFileSync(join(root, 'golden', 'display', 'cases.json'), JSON.stringify(cases));
    mkdirSync(join(root, 'assets', 'models'), { recursive: true });
    writeFileSync(join(root, 'assets', 'models', 'AgeModel5.tflite'), 'model');
    mkdirSync(join(root, 'tools', 'golden-recorder'), { recursive: true });
    writeFileSync(join(root, 'tools', 'golden-recorder', 'DisplayGoldenRecorderTest.kt'), '// recorder');
  });
  afterEach(() => {
    for (const dir of [root, native, temp]) rmSync(dir, { recursive: true, force: true });
  });

  function fakeRun(calls: { command: string; args: readonly string[]; env?: NodeJS.ProcessEnv }[], seen: { clone?: string }): Run {
    return (command, args, options = {}) => {
      calls.push({ command, args, ...(options.env ? { env: options.env } : {}) });
      if (command === 'git' && args[0] === '-C' && args[2] === 'rev-parse') return Promise.resolve(result({ output: `${COMMIT}\n` }));
      if (command === 'git' && args[0] === 'clone') {
        const clone = args.at(-1) ?? '';
        seen.clone = clone;
        mkdirSync(join(clone, 'app'), { recursive: true });
        writeFileSync(join(clone, 'app', 'build.gradle'), 'android {\n    testOptions {\n        unitTests.all {\n        }\n    }\n}\n');
        return Promise.resolve(result());
      }
      if (command.includes('gradlew')) {
        const out = options.env?.FACEBREAK_DISPLAY_OUT ?? '';
        const clone = seen.clone ?? '';
        // What the recorder would see in the clone.
        expect(existsSync(join(clone, ...DISPLAY_RECORDER_TARGET))).toBe(true);
        expect(existsSync(join(clone, 'app', 'google-services.json'))).toBe(true);
        expect(existsSync(join(clone, 'app', 'src', 'main', 'ml', 'AgeModel5.tflite'))).toBe(true);
        expect(readFileSync(join(clone, 'app', 'build.gradle'), 'utf8')).toContain('includeAndroidResources = true');
        writeFileSync(out, JSON.stringify(rawFor(cases)));
        return Promise.resolve(result());
      }
      return Promise.resolve(result());
    };
  }

  it('clones into a temporary directory, runs the Robolectric test there and writes golden/display/<id>.json', async () => {
    const calls: { command: string; args: readonly string[]; env?: NodeJS.ProcessEnv }[] = [];
    const seen: { clone?: string } = {};
    const files = await recordDisplay({ repoRoot: root, nativeRoot: native, run: fakeRun(calls, seen), tempRoot: temp, platform: 'linux', env: {}, log: () => undefined });
    expect(files).toHaveLength(11);
    const clone = calls.find((c) => c.args[0] === 'clone');
    expect(clone?.args).toEqual(['clone', '--local', '--quiet', native, seen.clone]);
    expect(seen.clone?.startsWith(temp)).toBe(true);
    const gradle = calls.find((c) => c.command.endsWith('gradlew'));
    expect(gradle?.args).toEqual(expect.arrayContaining([':app:testDebugUnitTest', '--tests', DISPLAY_RECORDER_CLASS]));
    expect(gradle?.args.some((a) => a.startsWith('-Dfacebreak.displayCases='))).toBe(true);
    expect(gradle?.args.some((a) => a.startsWith('-Dfacebreak.displayOut='))).toBe(true);
    for (const c of CATALOGUE) expect(existsSync(join(root, 'golden', 'display', `${c.id}.json`))).toBe(true);
    // Nothing was written under the native checkout, and the clone is gone.
    expect(readdirSync(native)).toEqual([]);
    expect(existsSync(seen.clone ?? '')).toBe(false);
  });

  it('needs the models', async () => {
    rmSync(join(root, 'assets'), { recursive: true });
    await expect(recordDisplay({ repoRoot: root, nativeRoot: native, run: fakeRun([], {}), tempRoot: temp, platform: 'linux', env: {} })).rejects.toThrow('assets:fetch');
  });
});
