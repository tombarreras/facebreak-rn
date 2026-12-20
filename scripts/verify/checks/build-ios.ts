// build-ios (macOS only): prebuild the test variant, pod install, and build a Release simulator
// app with xcodebuild. Research A-13: arm64 first, then the x86_64 simulator under Rosetta, except
// when ML Kit's pods are installed: their prebuilt MLImage framework has device-only arm64 slices, so
// the arm64 simulator link always fails, and trying it first costs a whole cold build.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { generateFixtureMap } from '../../fixtures/generate-map.ts';
import { assertBundled } from '../../licenses/assert-bundled.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';
import { iosBundleLocalizations, localeListProblem } from './locale-lists.ts';
import { exited, nodeTool } from './tool.ts';

const PREBUILD_TIMEOUT_MS = 10 * 60_000;
const PODS_TIMEOUT_MS = 15 * 60_000;
const XCODEBUILD_TIMEOUT_MS = 30 * 60_000;

export function derivedDataPath(artifactsDir: string): string {
  return join(artifactsDir, 'build', 'ios', 'DerivedData');
}

export function findWorkspace(iosDir: string, list: (dir: string) => string[] = (d) => (existsSync(d) ? readdirSync(d) : [])): string | undefined {
  return list(iosDir).find((f) => f.endsWith('.xcworkspace'));
}

export function findApp(productsDir: string, list: (dir: string) => string[] = (d) => (existsSync(d) ? readdirSync(d) : [])): string | undefined {
  const app = list(productsDir).find((f) => f.endsWith('.app'));
  return app ? join(productsDir, app) : undefined;
}

export function xcodebuildArgs(workspace: string, scheme: string, derivedData: string, arch: 'arm64' | 'x86_64'): string[] {
  return [
    '-workspace',
    workspace,
    '-scheme',
    scheme,
    '-configuration',
    'Release',
    '-sdk',
    'iphonesimulator',
    '-destination',
    `generic/platform=iOS Simulator`,
    '-derivedDataPath',
    derivedData,
    `ARCHS=${arch}`,
    'ONLY_ACTIVE_ARCH=NO',
    'CODE_SIGNING_ALLOWED=NO',
    'build',
  ];
}

/** Pods whose prebuilt frameworks link only for the x86_64 simulator (their arm64 slice is iOS-device). */
const X86_ONLY_PODS = ['MLImage', 'MLKitVision', 'MLKitFaceDetection'];

export function simulatorArchOrder(podNames: readonly string[]): readonly ('arm64' | 'x86_64')[] {
  return podNames.some((p) => X86_ONLY_PODS.includes(p)) ? ['x86_64', 'arm64'] : ['arm64', 'x86_64'];
}

export interface BuildIosDeps {
  readonly list?: (dir: string) => string[];
  /** 007 A-32: problems with the licence list in the built app (scripts/licenses/assert-bundled.ts). */
  readonly assertBundled?: (appPath: string, platform: 'android' | 'ios') => string[];
  /** 008 FR-029: reads a prebuilt file (Info.plist); undefined when missing. */
  readonly readText?: (path: string) => string | undefined;
}

export async function buildIos(ctx: CheckContext, deps: BuildIosDeps = {}): Promise<CheckOutcome> {
  const env = { ...ctx.env, APP_VARIANT: 'test', CI: '1' };
  generateFixtureMap(ctx.repoRoot);
  const prebuild = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'expo/bin/cli'), 'prebuild', '--platform', 'ios', '--no-install', '--clean'],
    { env, timeoutMs: PREBUILD_TIMEOUT_MS },
  );
  if (prebuild.exitCode !== 0) return { status: 'fail', reason: `expo prebuild ${exited(prebuild.exitCode, prebuild.timedOut, prebuild.spawnError)}` };

  const iosDir = join(ctx.repoRoot, 'ios');
  const pods = await ctx.run('pod', ['install'], { cwd: iosDir, env, timeoutMs: PODS_TIMEOUT_MS });
  if (pods.exitCode !== 0) return { status: 'fail', reason: `pod install ${exited(pods.exitCode, pods.timedOut, pods.spawnError)}` };

  const workspace = findWorkspace(iosDir, deps.list);
  if (!workspace) return { status: 'fail', reason: 'no .xcworkspace in ios/ after prebuild' };
  const scheme = workspace.replace(/\.xcworkspace$/, '');
  // 008 FR-029: the prebuilt CFBundleLocalizations is the shipped list.
  const plist = (deps.readText ?? ((p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : undefined)))(join(iosDir, scheme, 'Info.plist'));
  const localeProblem = localeListProblem('Info.plist CFBundleLocalizations', plist === undefined ? null : iosBundleLocalizations(plist));
  if (localeProblem !== '') return { status: 'fail', reason: localeProblem };
  const derivedData = derivedDataPath(ctx.artifactsDir);
  const attempts: string[] = [];
  const listDir = deps.list ?? ((d: string) => (existsSync(d) ? readdirSync(d) : []));
  const archs = simulatorArchOrder(listDir(join(iosDir, 'Pods')));
  for (const arch of archs) {
    const build = await ctx.run('xcodebuild', xcodebuildArgs(join(iosDir, workspace), scheme, derivedData, arch), {
      cwd: iosDir,
      env,
      timeoutMs: XCODEBUILD_TIMEOUT_MS,
    });
    if (build.exitCode === 0) {
      const app = findApp(join(derivedData, 'Build', 'Products', 'Release-iphonesimulator'), deps.list);
      if (!app) return { status: 'fail', reason: 'xcodebuild succeeded but no .app was found' };
      ctx.log(`[build-ios] built ${app} for ${arch}${attempts.length > 0 ? ` after ${attempts.join('; ')}` : ''}\n`);
      // 007 FR-050, A-32: the app must carry the iOS licence list, not prepare's js-only one.
      const licenceProblems = (deps.assertBundled ?? assertBundled)(app, 'ios');
      if (licenceProblems.length > 0) return { status: 'fail', reason: `licence list: ${licenceProblems[0] ?? ''}`, details: licenceProblems };
      return { status: 'pass', details: [ctx.rel(app)] };
    }
    const error = build.output.split(/\r?\n/).find((l) => /error:/.test(l))?.trim() ?? build.tail.split('\n').at(-1) ?? '';
    attempts.push(`${arch}: ${error}`);
  }
  return { status: 'fail', reason: `xcodebuild failed for ${archs.join(' and ')} (${attempts.join('; ')})` };
}
