import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

import type { NativeLibraryReport } from '@facebreak/core';
import { alignedExtra, makeElf, makeZip } from '@facebreak/core';

import { fakeContext } from '../test-support/fake-context.ts';
import { testApkPath } from './build-android.ts';
import type { AarRef } from './native-16kb.ts';
import { NO_AARS, native16kb, npmNativeLibraries, parseAarFailures, parseAarListing } from './native-16kb.ts';

const good = makeElf(64, [{ type: 1, align: 16384 }, { type: 1, align: 16384 }]);
const bad = makeElf(64, [{ type: 1, align: 4096 }]);

/** An APK whose libraries are stored at 16 KB-aligned offsets. */
function apk(libs: Record<string, Uint8Array>): Uint8Array {
  let offset = 0;
  const entries = Object.entries(libs).map(([name, data]) => {
    const extra = alignedExtra(name, offset);
    offset += 30 + name.length + extra + data.length;
    return { name, data, extra };
  });
  return makeZip(entries);
}

describe('native-16kb', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-16kb-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function context(env: NodeJS.ProcessEnv = {}) {
    return fakeContext({ id: 'native-16kb', repoRoot: root, env });
  }

  function writeApk(bytes: Uint8Array) {
    const ctx = context();
    const path = testApkPath(ctx.artifactsDir);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, bytes);
  }

  function writeAar(name: string, libs: Record<string, Uint8Array>, deflate = true): string {
    const path = join(root, 'gradle-cache', `${name}.aar`);
    mkdirSync(join(path, '..'), { recursive: true });
    const entries = Object.entries(libs).map(([n, data]) => (deflate ? { name: n, data: new Uint8Array(deflateRawSync(data)), method: 8 } : { name: n, data }));
    writeFileSync(path, makeZip(entries));
    return path;
  }

  const listing = (aars: AarRef[]) => () => Promise.resolve(aars);
  /** A listing with one clean AAR, for tests about the packages themselves. */
  const cleanAars = () => listing([{ gav: 'com.facebook.fbjni:fbjni:0.7.0', path: writeAar('fbjni', { 'jni/arm64-v8a/libfbjni.so': good }) }]);
  const readReport = () => JSON.parse(readFileSync(join(root, 'artifacts', 'verify', 'native-16kb', 'report.json'), 'utf8')) as NativeLibraryReport;

  it('is not-run when build-android has not produced the test APK', async () => {
    const outcome = await native16kb(context(), { listAars: listing([]) });
    expect(outcome).toEqual({ status: 'not-run', reason: 'artifacts/build/android/app-test.apk not found: build-android has not produced the test APK' });
  });

  it('passes aligned stored libraries and writes report.json and report.md', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good, 'lib/x86_64/libtflite.so': good }));
    const aar = writeAar('tflite', { 'jni/arm64-v8a/libtflite.so': good, 'jni/x86_64/libtflite.so': good });
    const outcome = await native16kb(context(), { listAars: listing([{ gav: 'org.tensorflow:tensorflow-lite:2.17.0', path: aar }]) });
    expect(outcome).toEqual({ status: 'pass', details: ['artifacts/verify/native-16kb/report.md', 'artifacts/verify/native-16kb/report.json'] });
    const report = readReport();
    expect(report.abis).toEqual(['arm64-v8a', 'x86_64']);
    expect(report.packages).toEqual(['artifacts/build/android/app-test.apk']);
    const fromApk = report.libraries.filter((l) => l.source === 'apk');
    // The APK copy of an AAR library is attributed to that AAR; the rest are built from source.
    expect(fromApk.map((l) => [l.name, l.origin])).toEqual([
      ['libapp.so', 'built from source'],
      ['libtflite.so', 'org.tensorflow:tensorflow-lite:2.17.0'],
    ]);
    expect(report.libraries.filter((l) => l.source === 'aar').map((l) => [l.abi, l.storage, l.offsetAligned])).toEqual([
      ['arm64-v8a', 'n/a', null],
      ['x86_64', 'n/a', null],
    ]);
    expect(readFileSync(join(root, 'artifacts', 'verify', 'native-16kb', 'report.md'), 'utf8')).toContain('| libapp.so | x86_64 | apk | built from source | 16384 | stored | yes | pass |');
  });

  it('fails a 4 KB-aligned library in an AAR (arm64), naming library, ABI and dependency, with the count of more problems', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const aar = writeAar('ml', { 'jni/arm64-v8a/libml.so': bad, 'jni/x86_64/libml.so': bad, 'jni/armeabi-v7a/libml.so': makeElf(32, [{ type: 1, align: 4096 }]) });
    const outcome = await native16kb(context(), { listAars: listing([{ gav: 'com.google.mlkit:face-detection:16.1.7', path: aar }]) });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toBe('libml.so (arm64-v8a, com.google.mlkit:face-detection:16.1.7): segment alignment 4096 < 16384 (+1 more)');
  });

  it('passes when only 32-bit AAR libraries are 4 KB-aligned, listing them as not-applicable (A-34)', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const aar = writeAar('rn', { 'jni/arm64-v8a/libjsi.so': good, 'jni/armeabi-v7a/libjsi.so': makeElf(32, [{ type: 1, align: 4096 }]), 'jni/x86/libjsi.so': makeElf(32, [{ type: 1, align: 4096 }]) });
    const outcome = await native16kb(context(), { listAars: listing([{ gav: 'com.facebook.react:react-android:0.88.1', path: aar }]) });
    expect(outcome.status).toBe('pass');
    const md = readFileSync(join(root, 'artifacts', 'verify', 'native-16kb', 'report.md'), 'utf8');
    expect(md).toContain('| libjsi.so | armeabi-v7a | aar | com.facebook.react:react-android:0.88.1 | 4096 | n/a | n/a | not-applicable |');
    expect(md).toContain('- libjsi.so (x86, com.facebook.react:react-android:0.88.1): segment alignment 4096 < 16384');
  });

  it('fails a library stored compressed in the APK', async () => {
    writeApk(makeZip([{ name: 'lib/x86_64/libapp.so', data: new Uint8Array(deflateRawSync(good)), method: 8 }]));
    const outcome = await native16kb(context(), { listAars: cleanAars() });
    expect(outcome.reason).toBe('libapp.so (x86_64, built from source): stored compressed in artifacts/build/android/app-test.apk; cannot be loaded in place');
  });

  it('fails an APK with no native libraries', async () => {
    writeApk(makeZip([{ name: 'AndroidManifest.xml', data: new Uint8Array(4) }]));
    const outcome = await native16kb(context(), { listAars: cleanAars() });
    expect(outcome.reason).toBe('no native libraries found in artifacts/build/android/app-test.apk');
  });

  it('also inspects FACEBREAK_RELEASE_PACKAGE', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const release = join(root, 'release.aab');
    writeFileSync(release, makeZip([{ name: 'base/lib/arm64-v8a/libapp.so', data: bad, extra: alignedExtra('base/lib/arm64-v8a/libapp.so') }]));
    const outcome = await native16kb(context({ FACEBREAK_RELEASE_PACKAGE: release }), { listAars: cleanAars() });
    expect(outcome.reason).toBe('libapp.so (arm64-v8a, built from source): segment alignment 4096 < 16384');
    expect(readReport().packages).toEqual(['artifacts/build/android/app-test.apk', 'release.aab']);
  });

  it('also inspects every .apk/.aab in artifacts/build/android/release/', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const dir = join(root, 'artifacts', 'build', 'android', 'release');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'app-release.apk'), apk({ 'lib/arm64-v8a/libapp.so': good }));
    expect((await native16kb(context(), { listAars: cleanAars() })).status).toBe('pass');
    expect(readReport().packages).toEqual(['artifacts/build/android/app-test.apk', 'artifacts/build/android/release/app-release.apk']);
  });

  it('fails, naming the step, when the Gradle listing fails: a missing AAR scan is never a pass', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const outcome = await native16kb(context(), { listAars: () => Promise.resolve('Gradle dependency listing (facebreakNativeLibs) exited with code 1: boom') });
    expect(outcome).toEqual({ status: 'fail', reason: 'Gradle dependency listing (facebreakNativeLibs) exited with code 1: boom' });
  });

  // Review finding: FR-001 / research A-19, R-2: the AAR scan is CI's only arm64 coverage.
  it('fails when the Gradle listing finds no AARs: a missing AAR scan is never a pass', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    expect(await native16kb(context(), { listAars: listing([]) })).toEqual({ status: 'fail', reason: NO_AARS });
  });

  it('fails, naming the dependency, when Gradle could not resolve an AAR (lenient view)', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    mkdirSync(join(root, 'android'), { recursive: true });
    writeFileSync(join(root, 'android', 'gradlew'), '');
    const output = 'FACEBREAK_AAR a:b:1 /nowhere/b.aar\nFACEBREAK_AAR_FAILURE Could not find org.tensorflow:tensorflow-lite:2.17.0.\nFACEBREAK_AAR_FAILURE Could not download x.aar\n';
    const ctx = fakeContext({ id: 'native-16kb', repoRoot: root, answer: () => ({ exitCode: 0, output }) });
    const outcome = await native16kb(ctx, { javaHome: () => '/jbr', platform: 'linux' });
    expect(outcome).toEqual({
      status: 'fail',
      reason: 'Gradle dependency listing (facebreakNativeLibs) could not resolve 2 AAR(s): Could not find org.tensorflow:tensorflow-lite:2.17.0. (+1 more)',
    });
  });

  it('parses FACEBREAK_AAR_FAILURE lines', () => {
    expect(parseAarFailures(['FACEBREAK_AAR g:n:1 /a.aar', 'FACEBREAK_AAR_FAILURE  boom ', 'noise'].join('\r\n'))).toEqual(['boom']);
    expect(parseAarListing('FACEBREAK_AAR_FAILURE boom')).toEqual([]);
  });

  it('runs the init script task in android/ when no listing is injected', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    mkdirSync(join(root, 'android'), { recursive: true });
    writeFileSync(join(root, 'android', 'gradlew'), '');
    const ctx = fakeContext({ id: 'native-16kb', repoRoot: root, answer: () => ({ exitCode: 0, output: 'FACEBREAK_AAR a:b:1 /nowhere/b.aar\n' }) });
    const outcome = await native16kb(ctx, { javaHome: () => '/jbr', platform: 'linux' });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('cannot read AAR a:b:1');
    const [call] = ctx.commands;
    expect(call?.command).toBe(join(root, 'android', 'gradlew'));
    expect(call?.args.slice(0, 4)).toEqual(['-I', '../scripts/verify/android/native-libs.init.gradle', ':app:facebreakNativeLibs', '-q']);
    expect(call?.options.cwd).toBe(join(root, 'android'));
  });

  it('fails naming the step when android/gradlew is missing', async () => {
    writeApk(apk({ 'lib/x86_64/libapp.so': good }));
    const outcome = await native16kb(context(), { platform: 'linux' });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/^Gradle dependency listing \(facebreakNativeLibs\): android\/gradlew not found/);
  });

  it('parses FACEBREAK_AAR lines and ignores the rest', () => {
    expect(parseAarListing('> Task :app:x\nFACEBREAK_AAR g:n:1 /a/b c.aar\r\nnoise\n')).toEqual([{ gav: 'g:n:1', path: '/a/b c.aar' }]);
  });

  it('finds prebuilt .so files in npm packages, skipping build outputs', () => {
    const lib = join(root, 'node_modules', '@scope', 'pkg', 'android', 'libs', 'arm64-v8a', 'libx.so');
    const built = join(root, 'node_modules', 'other', 'android', 'build', 'intermediates', 'x86_64', 'liby.so');
    for (const p of [lib, built]) {
      mkdirSync(join(p, '..'), { recursive: true });
      writeFileSync(p, good);
    }
    expect(npmNativeLibraries(root).map((l) => [l.pkg, l.abi, l.name])).toEqual([['@scope/pkg', 'arm64-v8a', 'libx.so']]);
  });
});
