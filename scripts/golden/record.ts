// `npm run golden:record -- --native <facebreak checkout> [--device <serial>]` (research §5.4;
// FR-011): records the golden references with the native Android app as the ground truth.
//  1. copies tools/golden-recorder/GoldenReferenceRecorderTest.kt into the native androidTest sources;
//  2. pushes the fixtures and the manifest to the device;
//  3. runs connectedDebugAndroidTest filtered to that class;
//  4. pulls the raw output and converts it into golden/references/<level>/<Model>.json;
//  5. updates only the sha256 fields of golden/models.lock.json;
//  6. deletes the copied test file (always), then prints `git diff --stat golden/`.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { GoldenLevel, ModelName, ModelsLock, ReferenceFile, ReferenceOutput } from '@facebreak/core';
import { isModelName, parseFixtureManifest, parseModelsLock, parseReferenceFile, round6, toCanonicalJson, topLabelsOf } from '@facebreak/core';

import { defaultProbe, findAndroidSdk } from '../verify/host.ts';
import { resolveJavaHome, sdkTool } from '../verify/device/android.ts';
import type { CommandResult } from '../verify/run-command.ts';

export const RECORDER_SOURCE = 'tools/golden-recorder/GoldenReferenceRecorderTest.kt';
export const RECORDER_CLASS = 'com.thomasjbarrerasconsulting.faces.ml.GoldenReferenceRecorderTest';
export const RECORDER_TARGET = ['app', 'src', 'androidTest', 'java', 'com', 'thomasjbarrerasconsulting', 'faces', 'ml', 'GoldenReferenceRecorderTest.kt'];
export const NATIVE_PACKAGE = 'com.thomasjbarrerasconsulting.faces';
export const DEVICE_DIR = '/data/local/tmp/facebreak-golden';
export const OUTPUT_FILE = 'files/golden-recorder-output.json';

/** What the Kotlin recorder writes (raw, not canonical). */
export interface RawRecorderOutput {
  /** What produced the outputs; RECORDER_SOURCE when absent. */
  readonly recorder?: string;
  readonly runtimeVersion: string;
  readonly device: string;
  readonly recordedAt: string;
  /** SHA-256 of each bundled model file by model name. */
  readonly models: Readonly<Record<string, string>>;
  readonly outputs: readonly {
    readonly fixtureId: string;
    readonly model: string;
    readonly level: GoldenLevel;
    readonly inputSha256: string | null;
    readonly faceFound: boolean;
    /** Face census of a pipeline row (009 FR-014): faces found and the largest two areas. */
    readonly faceCount?: number;
    readonly faceAreas?: readonly number[];
    /** [label, score] pairs in label (output tensor) order. */
    readonly scores: readonly (readonly [string, number])[];
  }[];
}

/** Converts raw recorder output into one canonical reference file per model and level. */
export function convertRecorderOutput(raw: RawRecorderOutput, lock: ModelsLock): ReferenceFile[] {
  const references: ReferenceFile[] = [];
  for (const level of ['model', 'pipeline'] as const) {
    for (const locked of lock.models) {
      const rows = raw.outputs.filter((o) => o.model === locked.name && o.level === level);
      if (rows.length === 0) continue;
      const modelSha256 = raw.models[locked.name];
      if (!modelSha256) throw new Error(`recorder output has no SHA-256 for ${locked.name}`);
      const outputs: ReferenceOutput[] = rows
        .map((row): ReferenceOutput => {
          // The census is copied unchanged, at pipeline level only (009 contracts/golden-amendments.md).
          const census =
            level === 'pipeline' && row.faceCount !== undefined && row.faceAreas !== undefined ? { faceCount: row.faceCount, faceAreas: [...row.faceAreas] } : {};
          if (!row.faceFound) return { fixtureId: row.fixtureId, inputSha256: null, faceFound: false, ...census, topLabels: [], scores: {} };
          const scores: Record<string, number> = {};
          for (const [label, score] of row.scores) scores[label] = round6(score);
          return { fixtureId: row.fixtureId, inputSha256: row.inputSha256, faceFound: true, ...census, topLabels: topLabelsOf(scores), scores };
        })
        .sort((a, b) => (a.fixtureId < b.fixtureId ? -1 : a.fixtureId > b.fixtureId ? 1 : 0));
      const reference: ReferenceFile = {
        version: 1,
        model: locked.name,
        level,
        modelSha256,
        recordedAt: raw.recordedAt,
        recorder: raw.recorder ?? RECORDER_SOURCE,
        runtimeVersion: raw.runtimeVersion,
        device: raw.device,
        outputs,
      };
      references.push(parseReferenceFile(JSON.parse(toCanonicalJson('reference', reference)), locked.labels));
    }
  }
  return references;
}

/** The lock with only the sha256 fields replaced by the recorder's model hashes. */
export function updateLockHashes(lock: ModelsLock, hashes: Readonly<Record<string, string>>): ModelsLock {
  return { ...lock, models: lock.models.map((m) => ({ ...m, sha256: hashes[m.name] ?? m.sha256 })) };
}

/**
 * Writes the references and the lock into the repository. With a `set` (`x86_64`: a recording
 * from an x86_64 emulator, research A-49; `ios`: this app's results on the iOS simulator, A-50)
 * only the pipeline references are written, to golden/references/<set>/, and the lock is left as
 * it is: model level always uses the default set, and the models are the same.
 */
export function writeRecording(repoRoot: string, raw: RawRecorderOutput, set?: 'x86_64' | 'ios'): ReferenceFile[] {
  const lockPath = join(repoRoot, 'golden', 'models.lock.json');
  const lock = parseModelsLock(JSON.parse(readFileSync(lockPath, 'utf8')));
  const references = convertRecorderOutput(raw, lock).filter((r) => set === undefined || r.level === 'pipeline');
  for (const reference of references) {
    const path = join(repoRoot, 'golden', 'references', ...(set ? [set] : []), reference.level, `${reference.model}.json`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, toCanonicalJson('reference', reference));
  }
  if (set) return references;
  const hashes = Object.fromEntries(Object.entries(raw.models).filter(([name]) => isModelName(name))) as Record<ModelName, string>;
  writeFileSync(lockPath, toCanonicalJson('lock', updateLockHashes(lock, hashes)));
  return references;
}

export type Run = (command: string, args: readonly string[], options?: { cwd?: string; env?: NodeJS.ProcessEnv; shell?: boolean }) => Promise<CommandResult>;

export const defaultRun: Run = (command, args, options = {}) =>
  new Promise((resolvePromise) => {
    const started = Date.now();
    const chunks: string[] = [];
    const child = spawn(command, [...args], { cwd: options.cwd, env: options.env ?? process.env, shell: options.shell ?? false });
    child.stdout.on('data', (d: Buffer) => {
      chunks.push(d.toString());
      process.stdout.write(d);
    });
    child.stderr.on('data', (d: Buffer) => {
      chunks.push(d.toString());
      process.stderr.write(d);
    });
    child.on('error', (e) => resolvePromise({ exitCode: null, durationMs: Date.now() - started, output: chunks.join(''), tail: e.message, timedOut: false, spawnError: e.message }));
    child.on('close', (code) => {
      const output = chunks.join('');
      resolvePromise({ exitCode: code, durationMs: Date.now() - started, output, tail: output.split('\n').slice(-20).join('\n'), timedOut: false });
    });
  });

export interface RecordOptions {
  readonly repoRoot: string;
  readonly nativeRoot: string;
  readonly device?: string;
  /** Record the x86_64 reference set instead of the default one (research A-49). */
  readonly set?: 'x86_64';
  readonly run?: Run;
  readonly adb?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly log?: (line: string) => void;
}

export async function recordGolden(options: RecordOptions): Promise<ReferenceFile[]> {
  const run = options.run ?? defaultRun;
  const log = options.log ?? ((line: string) => console.log(line));
  const platform = options.platform ?? process.platform;
  const env = { ...(options.env ?? process.env) };
  const sdk = findAndroidSdk({ ...defaultProbe, env });
  const adb = options.adb ?? (sdk ? sdkTool(sdk, platform, 'adb') : 'adb');
  const javaHome = resolveJavaHome({ ...defaultProbe, env });
  if (javaHome) env.JAVA_HOME = javaHome;
  if (sdk) env.ANDROID_HOME = sdk;
  const serial = options.device ? ['-s', options.device] : [];
  if (options.device) env.ANDROID_SERIAL = options.device;

  const manifestPath = join(options.repoRoot, 'golden', 'fixtures.manifest.json');
  const manifest = parseFixtureManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
  const privateDir = join(options.repoRoot, 'fixtures', 'private');
  const missing = manifest.fixtures.filter((f) => !existsSync(join(privateDir, ...f.file.split('/'))));
  if (missing.length > 0) throw new Error(`${missing.length} fixture files are missing under fixtures/private/: run npm run assets:fetch`);

  const target = join(options.nativeRoot, ...RECORDER_TARGET);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(options.repoRoot, ...RECORDER_SOURCE.split('/')), target);
  try {
    const check = async (step: string, result: Promise<CommandResult>) => {
      const r = await result;
      if (r.exitCode !== 0) throw new Error(`${step} failed: ${r.spawnError ?? r.tail}`);
      return r;
    };
    await check('adb shell rm', run(adb, [...serial, 'shell', 'rm', '-rf', DEVICE_DIR]));
    await check('adb push fixtures', run(adb, [...serial, 'push', privateDir, `${DEVICE_DIR}/fixtures`]));
    await check('adb push manifest', run(adb, [...serial, 'push', manifestPath, `${DEVICE_DIR}/manifest.json`]));
    const windows = platform === 'win32';
    await check(
      'connectedDebugAndroidTest',
      run(
        join(options.nativeRoot, windows ? 'gradlew.bat' : 'gradlew'),
        [
          ':app:connectedDebugAndroidTest',
          `-Pandroid.testInstrumentationRunnerArguments.class=${RECORDER_CLASS}`,
          // AGP uninstalls the app after connected tests, which deletes the recorder output before we can pull it.
          '-Pandroid.injected.androidTest.leaveApksInstalledAfterRun=true',
          '--console=plain',
        ],
        { cwd: options.nativeRoot, env, shell: windows },
      ),
    );
    const pulled = await check('pull recorder output', run(adb, [...serial, 'exec-out', 'run-as', NATIVE_PACKAGE, 'cat', OUTPUT_FILE]));
    const raw = JSON.parse(pulled.output) as RawRecorderOutput;
    const references = writeRecording(options.repoRoot, raw, options.set);
    log(`golden:record: wrote ${references.length} reference files`);
    return references;
  } finally {
    rmSync(target, { force: true });
    log(`golden:record: removed ${target}`);
  }
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { native: { type: 'string' }, device: { type: 'string' }, set: { type: 'string' } }, strict: true });
  if (!values.native || (values.set !== undefined && values.set !== 'x86_64')) {
    console.error('Usage: npm run golden:record -- --native <path to a facebreak checkout> [--device <adb serial>] [--set x86_64]');
    process.exitCode = 2;
  } else {
    const set = values.set === 'x86_64' ? { set: 'x86_64' as const } : {};
    recordGolden({ repoRoot, nativeRoot: resolve(values.native), ...(values.device ? { device: values.device } : {}), ...set })
      .then(async () => {
        const diff = await defaultRun('git', ['diff', '--stat', 'golden/'], { cwd: repoRoot });
        if (diff.output.trim() === '') console.log('golden:record: no changes in golden/');
      })
      .catch((error: unknown) => {
        console.error(`golden:record failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
  }
}
