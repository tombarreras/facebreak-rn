import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fakeContext } from '../test-support/fake-context.ts';
import { SHIPPED_LOCALE_TAGS } from '../../../packages/core/src/i18n/locale-data.ts';
import { buildIos, derivedDataPath, simulatorArchOrder } from './build-ios.ts';

const plistWith = (tags: readonly string[]) => `<plist><dict><key>CFBundleLocalizations</key>\n<array>${tags.map((t) => `<string>${t}</string>`).join('')}</array></dict></plist>`;
const plistOk = () => plistWith(SHIPPED_LOCALE_TAGS);

describe('build-ios', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-ios-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const list = (dir: string) => (dir.endsWith('ios') ? ['FaceBreaktest.xcworkspace', 'Podfile'] : dir.endsWith('Release-iphonesimulator') ? ['FaceBreaktest.app'] : []);

  it('prebuilds the test variant, runs pod install, builds a Release simulator app and finds the .app', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root });
    const outcome = await buildIos(ctx, { list, readText: plistOk, assertBundled: () => [] });
    const [prebuild, pods, xcode] = ctx.commands;
    expect(prebuild?.args.slice(1)).toEqual(['prebuild', '--platform', 'ios', '--no-install', '--clean']);
    expect(prebuild?.options.env?.APP_VARIANT).toBe('test');
    expect([pods?.command, ...(pods?.args ?? [])]).toEqual(['pod', 'install']);
    expect(pods?.options.cwd).toBe(join(root, 'ios'));
    expect(xcode?.command).toBe('xcodebuild');
    expect(xcode?.args).toEqual(
      expect.arrayContaining(['-scheme', 'FaceBreaktest', '-configuration', 'Release', '-sdk', 'iphonesimulator', 'ARCHS=arm64']),
    );
    expect(outcome).toEqual({
      status: 'pass',
      details: [`artifacts/build/ios/DerivedData/Build/Products/Release-iphonesimulator/FaceBreaktest.app`],
    });
    expect(derivedDataPath(ctx.artifactsDir)).toBe(join(root, 'artifacts', 'build', 'ios', 'DerivedData'));
  });

  // 007 contracts/licenses-build.md § Built-app assertion (T075).
  it('checks the app carries the iOS licence list after a successful build', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root });
    const calls: [string, string][] = [];
    const outcome = await buildIos(ctx, { list, readText: plistOk, assertBundled: (path, platform) => (calls.push([path, platform]), []) });
    expect(outcome.status).toBe('pass');
    expect(calls).toEqual([[join(derivedDataPath(ctx.artifactsDir), 'Build', 'Products', 'Release-iphonesimulator', 'FaceBreaktest.app'), 'ios']]);
  });

  it('fails when the app carries the js-only licence list', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root });
    const outcome = await buildIos(ctx, { list, readText: plistOk, assertBundled: () => ['the bundled licence list has no ios entry'] });
    expect(outcome).toMatchObject({ status: 'fail', reason: 'licence list: the bundled licence list has no ios entry' });
  });

  it('retries for the x86_64 simulator when the arm64 build fails (research A-13)', async () => {
    const ctx = fakeContext({
      id: 'build-ios',
      repoRoot: root,
      answer: ({ command, args }) => (command === 'xcodebuild' && args.includes('ARCHS=arm64') ? { exitCode: 65, output: 'error: building for iOS Simulator, but linking in object file built for iOS' } : {}),
    });
    const outcome = await buildIos(ctx, { list, readText: plistOk, assertBundled: () => [] });
    expect(outcome.status).toBe('pass');
    expect(ctx.commands.filter((c) => c.command === 'xcodebuild').map((c) => c.args.find((a) => a.startsWith('ARCHS=')))).toEqual(['ARCHS=arm64', 'ARCHS=x86_64']);
  });

  it('fails naming both architectures when neither builds', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root, answer: ({ command }) => (command === 'xcodebuild' ? { exitCode: 65, output: 'error: linker failed' } : {}) });
    const outcome = await buildIos(ctx, { list, readText: plistOk, assertBundled: () => [] });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('arm64: error: linker failed');
    expect(outcome.reason).toContain('x86_64: error: linker failed');
  });

  it('builds x86_64 first when ML Kit pods are installed, keeping arm64 as the fallback (research A-13)', async () => {
    const withMlKit = (dir: string) => (dir.endsWith('Pods') ? ['MLImage', 'MLKitVision', 'React-Core'] : list(dir));
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root });
    expect((await buildIos(ctx, { list: withMlKit, readText: plistOk, assertBundled: () => [] })).status).toBe('pass');
    expect(ctx.commands.filter((c) => c.command === 'xcodebuild').map((c) => c.args.find((a) => a.startsWith('ARCHS=')))).toEqual(['ARCHS=x86_64']);
    expect(simulatorArchOrder(['MLImage'])).toEqual(['x86_64', 'arm64']);
    expect(simulatorArchOrder(['React-Core'])).toEqual(['arm64', 'x86_64']);
  });

  it('fails when pod install fails', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root, answer: ({ command }) => (command === 'pod' ? { exitCode: 1 } : {}) });
    expect((await buildIos(ctx, { list, readText: plistOk, assertBundled: () => [] })).reason).toMatch(/pod install exited with code 1/);
  });

  // 008 FR-029 (T092): the prebuilt CFBundleLocalizations must equal the shipped list.
  it('fails before xcodebuild when Info.plist CFBundleLocalizations differs from SHIPPED_LOCALE_TAGS', async () => {
    const ctx = fakeContext({ id: 'build-ios', repoRoot: root });
    const drift = await buildIos(ctx, { list, readText: () => plistWith([...SHIPPED_LOCALE_TAGS.filter((t) => t !== 'ja'), 'en-XA']), assertBundled: () => [] });
    expect(drift).toEqual({ status: 'fail', reason: 'Info.plist CFBundleLocalizations differs from SHIPPED_LOCALE_TAGS: missing ja; extra en-XA' });
    expect(ctx.commands.map((c) => c.command)).not.toContain('xcodebuild');
    const missing = await buildIos(fakeContext({ id: 'build-ios', repoRoot: root }), { list, readText: () => undefined, assertBundled: () => [] });
    expect(missing).toEqual({ status: 'fail', reason: 'Info.plist CFBundleLocalizations: no locale list' });
  });
});
