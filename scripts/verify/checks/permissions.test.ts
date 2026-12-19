// permissions-android / permissions-ios (004 SC-006, tasks T059): fixture manifest dumps and plists.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkById } from '@facebreak/core';

import { fakeContext } from '../test-support/fake-context.ts';
import { testApkPath } from './build-android.ts';
import { derivedDataPath } from './build-ios.ts';
import { RUNNERS } from './index.ts';
import { BLOCKED_ANDROID_PERMISSIONS, blockedAndroidPermissions, blockedPlistKeys, manifestPermissions, permissionsAndroid, permissionsIos } from './permissions.ts';

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', 'permissions', name), 'utf8');

describe('permission parsing', () => {
  it('reads the uses-permission names of an aapt2 xmltree dump, not other android:name attributes', () => {
    expect(manifestPermissions(fixture('manifest-clean.txt'))).toEqual(['android.permission.CAMERA', 'android.permission.INTERNET']);
  });

  it('a clean manifest has no blocked permission; a blocked one is named', () => {
    expect(blockedAndroidPermissions(fixture('manifest-clean.txt'))).toEqual([]);
    expect(blockedAndroidPermissions(fixture('manifest-blocked.txt'))).toEqual(['android.permission.READ_MEDIA_IMAGES', 'android.permission.RECORD_AUDIO']);
  });

  it('every blocked permission is detected', () => {
    for (const permission of BLOCKED_ANDROID_PERMISSIONS) {
      const dump = `  E: manifest (line=2)\n    E: uses-permission (line=3)\n      A: http://schemas.android.com/apk/res/android:name(0x01010003)="${permission}" (Raw: "${permission}")\n`;
      expect(blockedAndroidPermissions(dump)).toEqual([permission]);
    }
  });

  it('the blocked list is the app config blocked list', () => {
    const source = readFileSync(join(__dirname, '..', '..', '..', 'app.config.ts'), 'utf8').replace(/\r\n/g, '\n');
    const list = /export const BLOCKED_ANDROID_PERMISSIONS = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...BLOCKED_ANDROID_PERMISSIONS]);
  });

  it('plist: the photo-library keys fail, a clean plist passes', () => {
    expect(blockedPlistKeys(fixture('info-clean.plist'))).toEqual([]);
    expect(blockedPlistKeys(fixture('info-photos.plist'))).toEqual(['NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription']);
  });
});

// 005 research §1, FR-025 (tasks T013): expo-sharing's manifest adds a <queries> ACTION_SEND entry and its
// FileProvider, neither of which is a permission; the check stays green.
describe('permissions with expo-sharing (005)', () => {
  it('a manifest with expo-sharing\'s queries entry and FileProvider has no blocked permission', () => {
    expect(manifestPermissions(fixture('manifest-sharing.txt'))).toEqual(['android.permission.CAMERA', 'android.permission.INTERNET']);
    expect(blockedAndroidPermissions(fixture('manifest-sharing.txt'))).toEqual([]);
  });
});

describe('permissions runners', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-permissions-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const placeApk = () => {
    const apk = testApkPath(join(root, 'artifacts'));
    mkdirSync(join(apk, '..'), { recursive: true });
    writeFileSync(apk, 'apk');
    return apk;
  };

  it('android: a missing APK is a fail with a reason, not a pass', async () => {
    const outcome = await permissionsAndroid(fakeContext({ id: 'permissions-android', repoRoot: root }), { aapt2: 'aapt2' });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toMatch(/no test APK/);
  });

  it('android: no aapt2 is a fail', async () => {
    placeApk();
    const outcome = await permissionsAndroid(
      fakeContext({
        id: 'permissions-android',
        repoRoot: root,
        host: { os: 'linux', iosAvailable: false, androidAvailable: false },
      }),
    );
    expect(outcome).toMatchObject({
      status: 'fail',
      reason: expect.stringMatching(/aapt2 not found/) as unknown,
    });
  });

  it('android: dumps the APK manifest and passes a clean one, fails a blocked one', async () => {
    const apk = placeApk();
    const clean = fakeContext({
      id: 'permissions-android',
      repoRoot: root,
      answer: () => ({ output: fixture('manifest-clean.txt') }),
    });
    await expect(permissionsAndroid(clean, { aapt2: '/sdk/build-tools/36.0.0/aapt2' })).resolves.toMatchObject({ status: 'pass' });
    expect(clean.commands[0]).toMatchObject({
      command: '/sdk/build-tools/36.0.0/aapt2',
      args: ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk],
    });
    const blocked = fakeContext({
      id: 'permissions-android',
      repoRoot: root,
      answer: () => ({ output: fixture('manifest-blocked.txt') }),
    });
    const outcome = await permissionsAndroid(blocked, { aapt2: 'aapt2' });
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toContain('android.permission.READ_MEDIA_IMAGES');
    const empty = fakeContext({
      id: 'permissions-android',
      repoRoot: root,
      answer: () => ({ output: '' }),
    });
    await expect(permissionsAndroid(empty, { aapt2: 'aapt2' })).resolves.toMatchObject({ status: 'fail' });
  });

  it('ios: a missing app is a fail; a clean plist passes; photo keys fail', async () => {
    await expect(permissionsIos(fakeContext({ id: 'permissions-ios', repoRoot: root }))).resolves.toMatchObject({
      status: 'fail',
      reason: expect.stringMatching(/no simulator \.app/) as unknown,
    });
    const products = join(derivedDataPath(join(root, 'artifacts')), 'Build', 'Products', 'Release-iphonesimulator');
    const list = (dir: string) => (dir === products ? ['FaceBreak.app'] : []);
    const clean = fakeContext({
      id: 'permissions-ios',
      repoRoot: root,
      answer: () => ({ output: fixture('info-clean.plist') }),
    });
    await expect(permissionsIos(clean, { list })).resolves.toMatchObject({
      status: 'pass',
    });
    expect(clean.commands[0]).toMatchObject({
      command: 'plutil',
      args: ['-convert', 'xml1', '-o', '-', join(products, 'FaceBreak.app', 'Info.plist')],
    });
    const photos = fakeContext({
      id: 'permissions-ios',
      repoRoot: root,
      answer: () => ({ output: fixture('info-photos.plist') }),
    });
    await expect(permissionsIos(photos, { list })).resolves.toMatchObject({
      status: 'fail',
      reason: expect.stringContaining('NSPhotoLibraryUsageDescription') as unknown,
    });
    const broken = fakeContext({
      id: 'permissions-ios',
      repoRoot: root,
      answer: () => ({ exitCode: 1 }),
    });
    await expect(permissionsIos(broken, { list })).resolves.toMatchObject({
      status: 'fail',
    });
  });

  it('is registered after the build on the Android and iOS lanes', () => {
    expect(checkById('permissions-android')).toMatchObject({
      dependsOn: ['build-android'],
      platform: 'android',
      ciJob: 'android-build',
      modes: ['full'],
    });
    expect(checkById('permissions-ios')).toMatchObject({
      dependsOn: ['build-ios'],
      platform: 'ios',
      ciJob: 'ios',
      macOnly: true,
    });
    expect(RUNNERS['permissions-android']).toBeDefined();
    expect(RUNNERS['permissions-ios']).toBeDefined();
  });
});
