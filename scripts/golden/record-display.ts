// `npm run golden:record-display -- --native <facebreak checkout>` (003 research §5;
// contracts/display-goldens.md § Recording): records the native formatter's lines for every case in
// golden/display/cases.json, with no device (Robolectric JVM test).
//  1. clones the native checkout into a temporary directory (`git clone --local`): the given native
//     repository is never written to;
//  2. in the clone: writes the placeholder google-services.json, copies the models into
//     app/src/main/ml/, turns on unitTests.includeAndroidResources (real strings for Robolectric) and
//     copies tools/golden-recorder/DisplayGoldenRecorderTest.kt into app/src/test/.../faces/ml/;
//  3. runs `gradlew :app:testDebugUnitTest --tests …DisplayGoldenRecorderTest`;
//  4. converts the raw output into one canonical golden/display/<classifierId>.json per classifier;
//  5. deletes the clone and prints `git diff --stat golden/display`.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { ClassifierId, DisplayCasesFile, DisplayOutputsFile } from '@facebreak/core';
import { CATALOGUE, DISPLAY_RECORDER, parseDisplayCases, parseDisplayOutputs, serializeDisplayOutputs } from '@facebreak/core';

import { resolveJavaHome } from '../verify/device/android.ts';
import { defaultProbe, findAndroidSdk } from '../verify/host.ts';
import type { Run } from './record.ts';
import { defaultRun } from './record.ts';

export const DISPLAY_RECORDER_CLASS = 'com.thomasjbarrerasconsulting.faces.ml.DisplayGoldenRecorderTest';
export const DISPLAY_RECORDER_TARGET = ['app', 'src', 'test', 'java', 'com', 'thomasjbarrerasconsulting', 'faces', 'ml', 'DisplayGoldenRecorderTest.kt'];
export const NATIVE_REPO = 'tombarreras/facebreak';

/** The native repository does not track google-services.json; the Google Services plugin needs one. */
export const PLACEHOLDER_GOOGLE_SERVICES = `${JSON.stringify(
  {
    project_info: { project_number: '000000000000', project_id: 'facebreak-recorder-placeholder' },
    client: [
      {
        client_info: { mobilesdk_app_id: '1:000000000000:android:0000000000000000', android_client_info: { package_name: 'com.thomasjbarrerasconsulting.faces' } },
        api_key: [{ current_key: 'placeholder' }],
      },
    ],
    configuration_version: '1',
  },
  null,
  2,
)}\n`;

/** What DisplayGoldenRecorderTest writes. */
export interface RawDisplayOutput {
  readonly jdk: string;
  readonly recordedAt: string;
  readonly errors: number;
  readonly outputs: readonly { id: string; classifier: string; locale: string; form: string; nativeLines: string[]; error?: string }[];
}

/** One canonical outputs file per classifier, checked one-to-one against cases.json. */
export function convertDisplayOutput(raw: RawDisplayOutput, cases: DisplayCasesFile, commit: string): DisplayOutputsFile[] {
  const failed = raw.outputs.filter((o) => o.error !== undefined);
  if (raw.errors > 0 || failed.length > 0) {
    throw new Error(`the native formatter failed on ${failed.length} cases, e.g. ${failed.slice(0, 3).map((o) => `${o.id} ${o.locale} ${o.form}: ${o.error ?? ''}`).join('; ')}`);
  }
  const key = (o: { id: string; locale: string; form: string }) => `${o.id}\u0000${o.locale}\u0000${o.form}`;
  const byKey = new Map(raw.outputs.map((o) => [key(o), o]));
  const files: DisplayOutputsFile[] = [];
  for (const classifier of CATALOGUE) {
    const own = cases.cases.filter((c) => c.classifier === classifier.id);
    const outputs = own.map((c) => {
      const o = byKey.get(key(c));
      if (!o) throw new Error(`the recorder output has no line for ${c.id} ${c.locale} ${c.form}`);
      return { id: c.id, locale: c.locale, form: c.form, nativeLines: [...o.nativeLines] };
    });
    const file: DisplayOutputsFile = {
      version: 1,
      classifier: classifier.id as ClassifierId,
      recordedAt: raw.recordedAt,
      recorder: DISPLAY_RECORDER,
      native: { repo: NATIVE_REPO, commit },
      jdk: raw.jdk,
      outputs,
    };
    files.push(parseDisplayOutputs(JSON.parse(serializeDisplayOutputs(file)), cases.cases));
  }
  return files;
}

export interface RecordDisplayOptions {
  readonly repoRoot: string;
  readonly nativeRoot: string;
  readonly run?: Run;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
  readonly tempRoot?: string;
  readonly log?: (line: string) => void;
}

/** Adds unitTests.includeAndroidResources to the clone's app/build.gradle (idempotent). */
export function withAndroidResources(gradle: string): string {
  if (gradle.includes('includeAndroidResources')) return gradle;
  const patched = gradle.replace(/(\n(\s*)unitTests\.all\s*\{)/, '\n$2unitTests.includeAndroidResources = true$1');
  if (patched === gradle) throw new Error('app/build.gradle has no testOptions { unitTests.all { … } } block to extend');
  return patched;
}

export async function recordDisplay(options: RecordDisplayOptions): Promise<DisplayOutputsFile[]> {
  const run = options.run ?? defaultRun;
  const log = options.log ?? ((line: string) => console.log(line));
  const platform = options.platform ?? process.platform;
  const windows = platform === 'win32';
  const env = { ...(options.env ?? process.env) };
  const javaHome = resolveJavaHome({ ...defaultProbe, env, platform });
  if (javaHome) env.JAVA_HOME = javaHome;
  const sdk = findAndroidSdk({ ...defaultProbe, env, platform });
  if (sdk) env.ANDROID_HOME = sdk;

  const casesPath = join(options.repoRoot, 'golden', 'display', 'cases.json');
  const cases = parseDisplayCases(JSON.parse(readFileSync(casesPath, 'utf8')));
  const modelsDir = join(options.repoRoot, 'assets', 'models');
  const models = existsSync(modelsDir) ? readdirSync(modelsDir).filter((f) => f.endsWith('.tflite')) : [];
  if (models.length === 0) throw new Error('no models under assets/models/: run npm run assets:fetch');

  const check = async (step: string, result: ReturnType<Run>) => {
    const r = await result;
    if (r.exitCode !== 0) throw new Error(`${step} failed: ${r.spawnError ?? r.tail}`);
    return r;
  };
  const commit = (await check('git rev-parse', run('git', ['-C', options.nativeRoot, 'rev-parse', 'HEAD']))).output.trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`cannot read the native commit (got "${commit}")`);

  const temp = mkdtempSync(join(options.tempRoot ?? tmpdir(), 'facebreak-display-'));
  const clone = join(temp, 'native');
  const rawPath = join(temp, 'display-raw.json');
  try {
    await check('git clone', run('git', ['clone', '--local', '--quiet', options.nativeRoot, clone]));
    await check('git checkout', run('git', ['-C', clone, 'checkout', '--quiet', commit]));
    writeFileSync(join(clone, 'app', 'google-services.json'), PLACEHOLDER_GOOGLE_SERVICES);
    const mlDir = join(clone, 'app', 'src', 'main', 'ml');
    mkdirSync(mlDir, { recursive: true });
    for (const model of models) copyFileSync(join(modelsDir, model), join(mlDir, model));
    const gradlePath = join(clone, 'app', 'build.gradle');
    writeFileSync(gradlePath, withAndroidResources(readFileSync(gradlePath, 'utf8')));
    const target = join(clone, ...DISPLAY_RECORDER_TARGET);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(options.repoRoot, ...DISPLAY_RECORDER.split('/')), target);
    if (!windows) await check('chmod gradlew', run('chmod', ['+x', join(clone, 'gradlew')]));

    // The test JVM inherits the environment; the -D flags are kept for a reader of the command.
    env.FACEBREAK_DISPLAY_CASES = casesPath;
    env.FACEBREAK_DISPLAY_OUT = rawPath;
    await check(
      'testDebugUnitTest',
      run(
        join(clone, windows ? 'gradlew.bat' : 'gradlew'),
        [
          '--no-daemon',
          '--console=plain',
          ':app:testDebugUnitTest',
          '--tests',
          DISPLAY_RECORDER_CLASS,
          `-Dfacebreak.displayCases=${casesPath}`,
          `-Dfacebreak.displayOut=${rawPath}`,
        ],
        { cwd: clone, env, shell: windows },
      ),
    );
    if (!existsSync(rawPath)) throw new Error('the recorder wrote no output (was the test skipped?)');
    const raw = JSON.parse(readFileSync(rawPath, 'utf8')) as RawDisplayOutput;
    const files = convertDisplayOutput(raw, cases, commit);
    for (const file of files) writeFileSync(join(options.repoRoot, 'golden', 'display', `${file.classifier}.json`), serializeDisplayOutputs(file));
    log(`golden:record-display: wrote ${files.length} files from ${NATIVE_REPO} ${commit} (JDK ${raw.jdk})`);
    return files;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { native: { type: 'string' } }, strict: true });
  if (!values.native) {
    console.error('Usage: npm run golden:record-display -- --native <path to a facebreak checkout>');
    process.exitCode = 2;
  } else {
    recordDisplay({ repoRoot, nativeRoot: resolve(values.native) })
      .then(async () => {
        const diff = await defaultRun('git', ['diff', '--stat', 'golden/display'], { cwd: repoRoot });
        if (diff.output.trim() === '') console.log('golden:record-display: no changes in golden/display');
      })
      .catch((error: unknown) => {
        console.error(`golden:record-display failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
  }
}
