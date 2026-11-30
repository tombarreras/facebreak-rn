// native-16kb (009 FR-001 - FR-003, contracts/native-16kb.md, research R-1, R-2, A-19): every
// native library in the packaged test APK (and a local release package, when there is one) and in
// every AAR of the app's resolved release dependencies must load on 16 KB-page Android devices:
// PT_LOAD segments aligned to 16384 and, inside an APK/AAB, stored uncompressed at a 16 KB-aligned
// offset. Writes artifacts/verify/native-16kb/report.json and report.md.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import type { NativeLibrary, NativeSource, NativeZipEntry } from '@facebreak/core';
import { entryData, judgeLibrary, listZipEntries, nativeLibraryPath, nativeReport, nativeReportMarkdown, readElfLoadAligns, ZIP_STORED } from '@facebreak/core';

import { resolveJavaHome } from '../device/android.ts';
import { defaultProbe } from '../host.ts';
import type { CheckContext, CheckOutcome } from '../types.ts';
import { testApkPath } from './build-android.ts';
import { exited } from './tool.ts';

export const BUILT_FROM_SOURCE = 'built from source';
export const INIT_SCRIPT = ['scripts', 'verify', 'android', 'native-libs.init.gradle'] as const;
const GRADLE_TIMEOUT_MS = 10 * 60_000;

export interface AarRef {
  /** group:name:version */
  readonly gav: string;
  readonly path: string;
}

/** Parses the `FACEBREAK_AAR <gav> <path>` lines printed by the init script's task. */
export function parseAarListing(output: string): AarRef[] {
  const refs: AarRef[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^FACEBREAK_AAR (\S+) (.+)$/.exec(line.trim());
    if (match?.[1] && match[2]) refs.push({ gav: match[1], path: match[2].trim() });
  }
  return refs;
}

/** Parses the `FACEBREAK_AAR_FAILURE <message>` lines: AARs Gradle could not resolve. */
export function parseAarFailures(output: string): string[] {
  const failures: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^FACEBREAK_AAR_FAILURE (.+)$/.exec(line.trim());
    if (match?.[1]) failures.push(match[1].trim());
  }
  return failures;
}

/** An empty AAR listing means the scan saw nothing (the app depends on fbjni, TFLite, ML Kit). */
export const NO_AARS = 'Gradle dependency listing (facebreakNativeLibs) found no AARs in releaseRuntimeClasspath: a missing AAR scan is never a pass';

function walk(dir: string, skip: (path: string) => boolean = () => false): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (skip(path)) return [];
    let stat;
    try {
      stat = statSync(path);
    } catch {
      return [];
    }
    return stat.isDirectory() ? walk(path, skip) : [path];
  });
}

/** Prebuilt `.so` files shipped by npm packages under their android/ folder (not build outputs). */
export function npmNativeLibraries(repoRoot: string): { readonly pkg: string; readonly abi: string; readonly name: string; readonly path: string }[] {
  const modules = join(repoRoot, 'node_modules');
  if (!existsSync(modules)) return [];
  const packages: string[] = [];
  for (const name of readdirSync(modules)) {
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) {
      const scope = join(modules, name);
      if (!statSync(scope).isDirectory()) continue;
      for (const sub of readdirSync(scope)) packages.push(`${name}/${sub}`);
    } else packages.push(name);
  }
  const buildDir = (p: string) => /[\\/](build|\.cxx|\.gradle|intermediates)$/.test(p);
  const out = [];
  for (const pkg of packages.sort()) {
    const androidDir = join(modules, ...pkg.split('/'), 'android');
    for (const file of walk(androidDir, buildDir)) {
      if (!file.endsWith('.so')) continue;
      const parts = file.split(sep);
      const abi = parts.at(-2) ?? '';
      out.push({ pkg, abi, name: basename(file), path: file });
    }
  }
  return out;
}

function elfOf(bytes: Uint8Array) {
  try {
    return readElfLoadAligns(bytes);
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

function inflate(bytes: Uint8Array, entry: NativeZipEntry): Uint8Array | Error {
  const raw = entryData(bytes, entry);
  if (entry.method === ZIP_STORED) return raw;
  try {
    return inflateRawSync(raw);
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

interface ScannedLibrary {
  readonly name: string;
  readonly abi: string;
  readonly elf: ReturnType<typeof elfOf>;
  readonly entry: NativeZipEntry;
}

function scanArchive(bytes: Uint8Array): ScannedLibrary[] {
  return listZipEntries(bytes).flatMap((entry) => {
    const where = nativeLibraryPath(entry.name);
    if (!where) return [];
    const data = inflate(bytes, entry);
    return [{ ...where, elf: data instanceof Error ? data : elfOf(data), entry }];
  });
}

/** The release packages to inspect besides the test APK (A-1): FACEBREAK_RELEASE_PACKAGE or artifacts/build/android/release/. */
export function releasePackages(ctx: CheckContext): string[] {
  const fromEnv = ctx.env.FACEBREAK_RELEASE_PACKAGE?.trim();
  if (fromEnv) return [isAbsolute(fromEnv) ? fromEnv : join(ctx.repoRoot, fromEnv)];
  return walk(join(ctx.artifactsDir, 'build', 'android', 'release'))
    .filter((f) => /\.(apk|aab)$/.test(f))
    .sort();
}

export interface Native16kbDeps {
  /** Lists the resolved AARs; returns an error message when the Gradle step fails. */
  readonly listAars?: (ctx: CheckContext) => Promise<AarRef[] | string>;
  readonly javaHome?: (env: NodeJS.ProcessEnv) => string | undefined;
  readonly platform?: NodeJS.Platform;
}

/** Runs the init script's task in android/ and parses its output. */
export async function gradleAarListing(ctx: CheckContext, deps: Native16kbDeps = {}): Promise<AarRef[] | string> {
  const androidDir = join(ctx.repoRoot, 'android');
  const windows = (deps.platform ?? process.platform) === 'win32';
  const gradlew = join(androidDir, windows ? 'gradlew.bat' : 'gradlew');
  if (!existsSync(gradlew)) return `Gradle dependency listing (facebreakNativeLibs): ${ctx.rel(gradlew)} not found (run build-android first)`;
  const javaHome = (deps.javaHome ?? ((env) => resolveJavaHome({ ...defaultProbe, env })))(ctx.env);
  const env = { ...ctx.env, APP_VARIANT: 'test', CI: '1', ...(javaHome ? { JAVA_HOME: javaHome } : {}), ...(ctx.host.androidSdk ? { ANDROID_HOME: ctx.host.androidSdk } : {}) };
  const initScript = relative(androidDir, join(ctx.repoRoot, ...INIT_SCRIPT)).split(sep).join('/');
  const result = await ctx.run(gradlew, ['-I', initScript, ':app:facebreakNativeLibs', '-q', '--no-configuration-cache', '--console=plain'], {
    cwd: androidDir,
    env,
    timeoutMs: GRADLE_TIMEOUT_MS,
    shell: windows,
  });
  if (result.exitCode !== 0) {
    const last = result.tail.split('\n').filter((l) => l.trim() !== '').at(-1) ?? '';
    return `Gradle dependency listing (facebreakNativeLibs) ${exited(result.exitCode, result.timedOut, result.spawnError)}: ${last}`.trim();
  }
  const failures = parseAarFailures(result.output);
  if (failures.length > 0) return `Gradle dependency listing (facebreakNativeLibs) could not resolve ${failures.length} AAR(s): ${firstWithCount(failures)}`;
  return parseAarListing(result.output);
}

function firstWithCount(problems: readonly string[]): string {
  const [first = 'failed'] = problems;
  return problems.length > 1 ? `${first} (+${problems.length - 1} more)` : first;
}

export async function native16kb(ctx: CheckContext, deps: Native16kbDeps = {}): Promise<CheckOutcome> {
  const apk = testApkPath(ctx.artifactsDir);
  if (!existsSync(apk)) return { status: 'not-run', reason: `${ctx.rel(apk)} not found: build-android has not produced the test APK` };
  const packages = [apk, ...releasePackages(ctx)];
  const missing = packages.find((p) => !existsSync(p));
  if (missing) return { status: 'fail', reason: `release package ${ctx.rel(missing)} (FACEBREAK_RELEASE_PACKAGE) not found` };

  const aars = await (deps.listAars ?? ((c) => gradleAarListing(c, deps)))(ctx);
  if (typeof aars === 'string') return { status: 'fail', reason: aars };
  if (aars.length === 0) return { status: 'fail', reason: NO_AARS };
  ctx.log(`[native-16kb] ${aars.length} resolved AAR(s)\n`);

  const libraries: NativeLibrary[] = [];
  const aarOrigin = new Map<string, string>();
  for (const aar of aars) {
    let scanned: ScannedLibrary[];
    try {
      scanned = scanArchive(readFileSync(aar.path));
    } catch (error) {
      return { status: 'fail', reason: `cannot read AAR ${aar.gav} (${aar.path}): ${error instanceof Error ? error.message : String(error)}` };
    }
    for (const lib of scanned) {
      aarOrigin.set(`${lib.abi}/${lib.name}`, aar.gav);
      libraries.push(judgeLibrary({ name: lib.name, abi: lib.abi, source: 'aar', origin: aar.gav, elf: lib.elf, package: basename(aar.path) }));
    }
  }
  const npmOrigin = new Map<string, string>();
  for (const lib of npmNativeLibraries(ctx.repoRoot)) {
    npmOrigin.set(`${lib.abi}/${lib.name}`, `npm ${lib.pkg}`);
    libraries.push(judgeLibrary({ name: lib.name, abi: lib.abi, source: 'npm', origin: `npm ${lib.pkg}`, elf: elfOf(readFileSync(lib.path)), package: ctx.rel(lib.path) }));
  }
  for (const pkg of packages) {
    const source: NativeSource = pkg.endsWith('.aab') ? 'aab' : 'apk';
    for (const lib of scanArchive(readFileSync(pkg))) {
      const key = `${lib.abi}/${lib.name}`;
      const origin = aarOrigin.get(key) ?? npmOrigin.get(key) ?? BUILT_FROM_SOURCE;
      libraries.push(judgeLibrary({ name: lib.name, abi: lib.abi, source, origin, elf: lib.elf, entry: lib.entry, package: ctx.rel(pkg) }));
    }
  }

  const report = nativeReport(packages.map((p) => ctx.rel(p)), libraries);
  const dir = join(ctx.artifactsDir, 'verify', 'native-16kb');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), nativeReportMarkdown(report));
  for (const problem of report.problems) ctx.log(`[native-16kb] ${problem}\n`);
  ctx.log(`[native-16kb] ${report.libraries.length} libraries, ABIs ${report.abis.join(', ')}: ${report.verdict}\n`);
  const details = [ctx.rel(join(dir, 'report.md')), ctx.rel(join(dir, 'report.json'))];
  if (report.verdict === 'fail') return { status: 'fail', reason: firstWithCount(report.problems), details };
  return { status: 'pass', details };
}
