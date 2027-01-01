import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';

import { alignedExtra, makeElf, makeZip } from '../../packages/core/src/native/test-data.ts';
import type { ReleaseFiles } from './inspect.ts';
import { AAB_BUNDLE, APK_BUNDLE, badgingProblems, releaseProblems } from './inspect.ts';

const expected = { packageName: 'com.example.app', versionCode: 101, versionName: '1.56.0' };
const badging = [
  "package: name='com.example.app' versionCode='101' versionName='1.56.0' platformBuildVersionName='16' compileSdkVersion='36'",
  "application-label:'FaceBreak'",
  "native-code: 'arm64-v8a' 'armeabi-v7a'",
].join('\n');
const bytes = (text: string) => new Uint8Array(Buffer.from(text));
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const model = bytes('model');
const js = 'app code build/facebreak/maven-deps.json android:com.example:lib@1.0';

function files(options: { js?: string; aabJs?: string; align?: number; model?: Uint8Array; extra?: Uint8Array; badging?: string; tree?: string } = {}): ReleaseFiles {
  const source = options.js ?? js;
  const lib = 'lib/arm64-v8a/libapp.so';
  const elf = makeElf(64, [{ type: 1, align: options.align ?? 16384 }]);
  return {
    // The library comes first, so its data offset is easy to align.
    apk: makeZip([
      { name: lib, data: elf, extra: alignedExtra(lib) },
      { name: APK_BUNDLE, data: new Uint8Array(deflateRawSync(bytes(source))), method: 8 },
      { name: 'res/a.tflite', data: options.model ?? model },
      { name: 'res/b.jpg', data: options.extra ?? bytes('icon') },
    ]),
    aab: makeZip([{ name: AAB_BUNDLE, data: bytes(options.aabJs ?? source) }]),
    badging: options.badging ?? badging,
    manifestTree: options.tree ?? 'E: manifest (line=2)\n',
    models: new Map([['a.tflite', sha(model)]]),
    fixtures: new Map([[sha(bytes('face')), 'fixtures/private/face.jpg']]),
    markers: ['FACEBREAK_FAKE_STORE'],
  };
}

describe('release checks (011 FR-005)', () => {
  it('passes a good build', () => {
    expect(releaseProblems(files(), expected)).toEqual([]);
  });

  it.each([
    ['a wrong version code', badging.replace("versionCode='101'", "versionCode='55'"), 'version code is 55, expected 101'],
    ['another package', badging.replace('com.example.app', 'com.example.app.test'), 'package name is com.example.app.test, expected com.example.app'],
    ['a debuggable build', `${badging}\napplication-debuggable`, 'the build is debuggable'],
    ['an extra ABI', badging.replace("'armeabi-v7a'", "'armeabi-v7a' 'x86_64'"), 'ABI list is arm64-v8a, armeabi-v7a, x86_64, expected arm64-v8a, armeabi-v7a'],
    ['no output', '', 'package name is missing, expected com.example.app'],
  ])('reports %s', (_name, text, problem) => {
    expect(badgingProblems(text, expected)).toContain(problem);
  });

  it.each<[string, Parameters<typeof files>[0], RegExp]>([
    ['a test-only marker', { js: `${js} FACEBREAK_FAKE_STORE` }, /test-only marker FACEBREAK_FAKE_STORE/],
    ['a fixture photo', { extra: bytes('face') }, /res\/b\.jpg is the fixture fixtures\/private\/face\.jpg/],
    ['a changed model', { model: bytes('other') }, /model a\.tflite is missing or differs/],
    ['a 4 KB-aligned library', { align: 4096 }, /16 KB: .*segment alignment 4096/],
    ['a missing licence list', { js: 'app code' }, /licence list/],
    ['different JavaScript in the app bundle', { aabJs: 'other' }, /different JavaScript/],
    ['no manifest', { tree: '' }, /printed no manifest/],
    ['a blocked permission', { tree: 'E: manifest\n  E: uses-permission\n    A: android:name(0x01010003)="android.permission.RECORD_AUDIO"\n' }, /blocked permission android\.permission\.RECORD_AUDIO/],
  ])('reports %s', (_name, options, problem) => {
    expect(releaseProblems(files(options), expected).join('\n')).toMatch(problem);
  });
});
