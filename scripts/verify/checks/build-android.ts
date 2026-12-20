// build-android: prebuild the test variant and build a debug-signed release APK with an
// embedded bundle (research §3, A-24). The APK path goes into `details` for the device checks.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { generateFixtureMap } from '../../fixtures/generate-map.ts';
import { assertBundled } from '../../licenses/assert-bundled.ts';
import { defaultProbe } from '../host.ts';
import { resolveJavaHome } from '../device/android.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';
import { androidLocalesConfigTags, localeListProblem } from './locale-lists.ts';
import { exited, nodeTool } from './tool.ts';

const PREBUILD_TIMEOUT_MS = 10 * 60_000;
const GRADLE_TIMEOUT_MS = 30 * 60_000;

/** Where build-android leaves the APK for the device checks. */
export function testApkPath(artifactsDir: string): string {
  return join(artifactsDir, 'build', 'android', 'app-test.apk');
}

export function gradleError(output: string): string | undefined {
  const lines = output.split(/\r?\n/);
  const what = lines.findIndex((l) => l.includes("What went wrong:"));
  if (what >= 0) return lines.slice(what + 1, what + 4).map((l) => l.trim()).filter(Boolean).join(' ');
  return lines.find((l) => /^e: |error:|FAILURE:/.test(l.trim()))?.trim();
}

export interface BuildAndroidDeps {
  readonly javaHome?: (env: NodeJS.ProcessEnv) => string | undefined;
  readonly platform?: NodeJS.Platform;
  readonly exists?: (path: string) => boolean;
  readonly copy?: (from: string, to: string) => void;
  /** 007 A-32: problems with the licence list in the built app (scripts/licenses/assert-bundled.ts). */
  readonly assertBundled?: (appPath: string, platform: 'android' | 'ios') => string[];
  /** 008 FR-029: reads a prebuilt file (locales_config.xml); undefined when missing. */
  readonly readText?: (path: string) => string | undefined;
}

const readIfExists = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);

export async function buildAndroid(ctx: CheckContext, deps: BuildAndroidDeps = {}): Promise<CheckOutcome> {
  const exists = deps.exists ?? existsSync;
  const copy = deps.copy ?? copyFileSync;
  if (!ctx.host.androidSdk) {
    return { status: 'fail', reason: 'Android SDK not found: set ANDROID_HOME (research A-19)' };
  }
  const javaHome = (deps.javaHome ?? ((env) => resolveJavaHome({ ...defaultProbe, env })))(ctx.env);
  if (!javaHome) {
    return { status: 'fail', reason: 'Java not found: set JAVA_HOME or install Android Studio (its JBR is used)' };
  }
  const env = { ...ctx.env, APP_VARIANT: 'test', ANDROID_HOME: ctx.host.androidSdk, JAVA_HOME: javaHome, CI: '1' };
  generateFixtureMap(ctx.repoRoot);

  const prebuild = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'expo/bin/cli'), 'prebuild', '--platform', 'android', '--no-install', '--clean'],
    { env, timeoutMs: PREBUILD_TIMEOUT_MS },
  );
  if (prebuild.exitCode !== 0) {
    return { status: 'fail', reason: `expo prebuild ${exited(prebuild.exitCode, prebuild.timedOut, prebuild.spawnError)}` };
  }

  const androidDir = join(ctx.repoRoot, 'android');
  // 008 FR-029: the prebuilt per-app language list is the shipped list.
  const localesConfig = (deps.readText ?? readIfExists)(join(androidDir, 'app', 'src', 'main', 'res', 'xml', 'locales_config.xml'));
  const localeProblem = localeListProblem('locales_config.xml', localesConfig === undefined ? null : androidLocalesConfigTags(localesConfig));
  if (localeProblem !== '') return { status: 'fail', reason: localeProblem };
  const windows = (deps.platform ?? process.platform) === 'win32';
  const gradlew = join(androidDir, windows ? 'gradlew.bat' : 'gradlew');
  // FACEBREAK_ANDROID_ARCHS (e.g. "x86_64" in CI) limits the native ABIs built; RN otherwise compiles
  // its C++ for all four, which took CI past its time limit.
  const archs = ctx.env.FACEBREAK_ANDROID_ARCHS?.trim();
  const gradleArgs = [':app:assembleRelease', ...(archs ? [`-PreactNativeArchitectures=${archs}`] : []), '--console=plain'];
  const gradle = await ctx.run(gradlew, gradleArgs, {
    cwd: androidDir,
    env,
    timeoutMs: GRADLE_TIMEOUT_MS,
    shell: windows,
  });
  if (gradle.exitCode !== 0) {
    const cause = gradleError(gradle.output) ?? gradle.tail.split('\n').at(-1) ?? '';
    return { status: 'fail', reason: `gradle ${exited(gradle.exitCode, gradle.timedOut, gradle.spawnError)}: ${cause}`.trim() };
  }
  const built = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  if (!exists(built)) return { status: 'fail', reason: `gradle succeeded but ${ctx.rel(built)} is missing` };
  const apk = testApkPath(ctx.artifactsDir);
  mkdirSync(join(apk, '..'), { recursive: true });
  copy(built, apk);
  ctx.log(`[build-android] APK: ${apk}\n`);
  // 007 FR-050, A-32: the APK must carry the Android licence list, not prepare's js-only one.
  const licenceProblems = (deps.assertBundled ?? assertBundled)(apk, 'android');
  if (licenceProblems.length > 0) return { status: 'fail', reason: `licence list: ${licenceProblems[0] ?? ''}`, details: licenceProblems };
  return { status: 'pass', details: [ctx.rel(apk)] };
}
