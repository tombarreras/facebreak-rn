import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fakeContext } from '../test-support/fake-context.ts';
import { SHIPPED_LOCALE_TAGS } from '../../../packages/core/src/i18n/locale-data.ts';
import { buildAndroid, gradleError, testApkPath } from './build-android.ts';

const localesConfig = (tags: readonly string[]) => ['<locale-config xmlns:android="http://schemas.android.com/apk/res/android">', ...tags.map((t) => `  <locale android:name="${t}"/>`), '</locale-config>'].join('\n');

describe('build-android', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-build-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const deps = (copied: string[] = []) => ({
    javaHome: () => '/jbr',
    platform: 'linux' as const,
    exists: () => true,
    copy: (from: string, to: string) => {
      copied.push(from, to);
    },
    assertBundled: () => [],
    readText: () => localesConfig(SHIPPED_LOCALE_TAGS),
  });

  // 007 contracts/licenses-build.md § Built-app assertion (T075).
  it('checks the APK carries the Android licence list after a successful build', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    const calls: [string, string][] = [];
    const outcome = await buildAndroid(ctx, { ...deps(), assertBundled: (path, platform) => (calls.push([path, platform]), []) });
    expect(outcome.status).toBe('pass');
    expect(calls).toEqual([[testApkPath(ctx.artifactsDir), 'android']]);
  });

  it('fails when the APK carries the js-only licence list', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    const outcome = await buildAndroid(ctx, { ...deps(), assertBundled: () => ['the bundled licence list was not generated for android'] });
    expect(outcome).toMatchObject({ status: 'fail', reason: 'licence list: the bundled licence list was not generated for android' });
  });

  it('runs APP_VARIANT=test expo prebuild, then gradlew :app:assembleRelease, and reports the APK', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    const copied: string[] = [];
    const outcome = await buildAndroid(ctx, deps(copied));
    expect(outcome).toEqual({ status: 'pass', details: ['artifacts/build/android/app-test.apk'] });
    const [prebuild, gradle] = ctx.commands;
    expect(prebuild?.args.slice(1)).toEqual(['prebuild', '--platform', 'android', '--no-install', '--clean']);
    expect(prebuild?.options.env?.APP_VARIANT).toBe('test');
    expect(gradle?.command).toBe(join(root, 'android', 'gradlew'));
    expect(gradle?.args).toEqual([':app:assembleRelease', '--console=plain']);
    expect(gradle?.options.cwd).toBe(join(root, 'android'));
    expect(gradle?.options.env?.JAVA_HOME).toBe('/jbr');
    expect(gradle?.options.env?.ANDROID_HOME).toBe('/sdk');
    expect(copied).toEqual([join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), testApkPath(ctx.artifactsDir)]);
  });

  it('limits native ABIs when FACEBREAK_ANDROID_ARCHS is set (CI builds x86_64 only)', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root, env: { FACEBREAK_ANDROID_ARCHS: 'x86_64' } });
    await buildAndroid(ctx, deps());
    expect(ctx.commands[1]?.args).toEqual([':app:assembleRelease', '-PreactNativeArchitectures=x86_64', '--console=plain']);
  });

  it('uses gradlew.bat through the shell on Windows', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    await buildAndroid(ctx, { ...deps(), platform: 'win32' });
    expect(ctx.commands[1]?.command).toBe(join(root, 'android', 'gradlew.bat'));
    expect(ctx.commands[1]?.options.shell).toBe(true);
  });

  it('fails with the Gradle error when the build fails', async () => {
    const output = 'FAILURE: Build failed with an exception.\n\n* What went wrong:\nExecution failed for task \':app:compileReleaseKotlin\'.\n> Compilation error\n';
    const ctx = fakeContext({
      id: 'build-android',
      repoRoot: root,
      answer: ({ args }) => (args[0] === ':app:assembleRelease' ? { exitCode: 1, output, tail: output } : {}),
    });
    const outcome = await buildAndroid(ctx, deps());
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain("Execution failed for task ':app:compileReleaseKotlin'.");
  });

  it('fails when prebuild fails, without running Gradle', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root, answer: () => ({ exitCode: 1 }) });
    const outcome = await buildAndroid(ctx, deps());
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('expo prebuild exited with code 1');
    expect(ctx.commands).toHaveLength(1);
  });

  it('fails when no SDK or no Java is found', async () => {
    const noSdk = fakeContext({ id: 'build-android', repoRoot: root, host: { os: 'linux', iosAvailable: false, androidAvailable: false } });
    expect((await buildAndroid(noSdk, deps())).reason).toMatch(/Android SDK not found/);
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    expect((await buildAndroid(ctx, { ...deps(), javaHome: () => undefined })).reason).toMatch(/Java not found/);
  });

  it('fails when the APK is missing after a successful build', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    const outcome = await buildAndroid(ctx, { ...deps(), exists: () => false });
    expect(outcome.reason).toMatch(/app-release.apk is missing/);
  });

  it('extracts the first Gradle error line', () => {
    expect(gradleError('e: file.kt:3:1 Unresolved reference\n')).toBe('e: file.kt:3:1 Unresolved reference');
    expect(gradleError('all good')).toBeUndefined();
  });

  // 008 FR-029 (T092): the prebuilt locales_config.xml must equal the shipped list.
  it('fails before Gradle when locales_config.xml differs from SHIPPED_LOCALE_TAGS', async () => {
    const ctx = fakeContext({ id: 'build-android', repoRoot: root });
    const outcome = await buildAndroid(ctx, { ...deps(), readText: () => localesConfig(SHIPPED_LOCALE_TAGS.filter((t) => t !== 'he')) });
    expect(outcome).toEqual({ status: 'fail', reason: 'locales_config.xml differs from SHIPPED_LOCALE_TAGS: missing he' });
    expect(ctx.commands).toHaveLength(1);
    const missing = await buildAndroid(fakeContext({ id: 'build-android', repoRoot: root }), { ...deps(), readText: () => undefined });
    expect(missing).toEqual({ status: 'fail', reason: 'locales_config.xml: no locale list' });
  });
});
