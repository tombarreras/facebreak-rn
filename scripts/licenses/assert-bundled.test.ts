// scripts/licenses/assert-bundled.ts (007 contracts/licenses-build.md § Built-app assertion; T075, A-32).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

import { assertBundled, bundledLicenceProblems, readZipEntry } from './assert-bundled.ts';

const ANDROID_BUNDLE = 'xx\u0000android/app/build/facebreak/maven-deps.json\u0000android:androidx.core:core@1.13.1\u0000npm:react@19.3.0\u0000';
const IOS_BUNDLE = 'xx\u0000ios/Pods/Target Support Files/Pods-FaceBreak/Pods-FaceBreak-acknowledgements.plist\u0000ios:rnscreens@4.30.1\u0000';
const JS_ONLY_BUNDLE = 'xx\u0000package-lock.json\u0000npm:react@19.3.0\u0000asset:flaticon-crown\u0000';

/** A minimal ZIP with the given entries (method 8 for deflated, 0 for stored). */
function zip(entries: { name: string; data: Buffer; deflate: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const body = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(entry.deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(entry.deflate ? 8 : 0, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

describe('scripts/licenses/assert-bundled.ts', () => {
  it('passes for the matching platform with an entry of that source', () => {
    expect(bundledLicenceProblems(ANDROID_BUNDLE, 'android')).toEqual([]);
    expect(bundledLicenceProblems(IOS_BUNDLE, 'ios')).toEqual([]);
  });

  it('fails for a js-only list', () => {
    expect(bundledLicenceProblems(JS_ONLY_BUNDLE, 'android')).toHaveLength(2);
    expect(bundledLicenceProblems(JS_ONLY_BUNDLE, 'ios')).toHaveLength(2);
  });

  it('fails for a mismatched platform', () => {
    expect(bundledLicenceProblems(ANDROID_BUNDLE, 'ios').length).toBeGreaterThan(0);
    expect(bundledLicenceProblems(IOS_BUNDLE, 'android').length).toBeGreaterThan(0);
  });

  it('reads stored and deflated ZIP entries', () => {
    const archive = zip([
      { name: 'AndroidManifest.xml', data: Buffer.from('manifest'), deflate: false },
      { name: 'assets/index.android.bundle', data: Buffer.from(ANDROID_BUNDLE), deflate: true },
    ]);
    expect(readZipEntry(archive, 'AndroidManifest.xml')?.toString()).toBe('manifest');
    expect(readZipEntry(archive, 'assets/index.android.bundle')?.toString()).toBe(ANDROID_BUNDLE);
    expect(readZipEntry(archive, 'missing')).toBeUndefined();
  });

  it('checks an APK file and an .app folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'facebreak-assert-'));
    try {
      const apk = join(dir, 'app.apk');
      writeFileSync(apk, zip([{ name: 'assets/index.android.bundle', data: Buffer.from(JS_ONLY_BUNDLE), deflate: true }]));
      expect(assertBundled(apk, 'android')).toHaveLength(2);
      const app = join(dir, 'FaceBreak.app');
      mkdirSync(app);
      writeFileSync(join(app, 'main.jsbundle'), IOS_BUNDLE);
      expect(assertBundled(app, 'ios')).toEqual([]);
      expect(assertBundled(join(dir, 'missing.apk'), 'android')).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
