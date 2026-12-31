// The release checks (011 FR-005) on the production APK and app bundle that build-android.ts made.
// Pure apart from the callers' file reads, and strict: anything missing is a problem, never a pass.
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

import type { NativeZipEntry } from '@facebreak/core';
import { entryData, judgeLibrary, listZipEntries, nativeLibraryPath, readElfLoadAligns, ZIP_STORED } from '@facebreak/core';

import { bundledLicenceProblems } from '../licenses/assert-bundled.ts';
import { blockedAndroidPermissions } from '../verify/checks/permissions.ts';

/** The ABIs the native app ships (011 FR-004). */
export const RELEASE_ABIS = ['arm64-v8a', 'armeabi-v7a'] as const;
export const APK_BUNDLE = 'assets/index.android.bundle';
export const AAB_BUNDLE = `base/${APK_BUNDLE}`;

export interface Expected {
  readonly packageName: string;
  readonly versionCode: number;
  readonly versionName: string;
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function contents(zip: Uint8Array, entry: NativeZipEntry): Uint8Array {
  const raw = entryData(zip, entry);
  return entry.method === ZIP_STORED ? raw : inflateRawSync(raw);
}

/** Problems in `aapt2 dump badging`: identity, version, debuggable and ABIs. */
export function badgingProblems(badging: string, expected: Expected): string[] {
  const problems: string[] = [];
  const line = /^package: (.*)$/m.exec(badging)?.[1] ?? '';
  const field = (name: string) => new RegExp(`(?:^| )${name}='([^']*)'`).exec(line)?.[1];
  const compare = (what: string, actual: string | undefined, wanted: string) => {
    if (actual !== wanted) problems.push(`${what} is ${actual ?? 'missing'}, expected ${wanted}`);
  };
  compare('package name', field('name'), expected.packageName);
  compare('version code', field('versionCode'), String(expected.versionCode));
  compare('version name', field('versionName'), expected.versionName);
  if (/^application-debuggable/m.test(badging)) problems.push('the build is debuggable');
  const native = /^native-code: (.*)$/m.exec(badging)?.[1] ?? '';
  const abis = [...native.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '').sort();
  compare('ABI list', abis.join(', ') || undefined, [...RELEASE_ABIS].sort().join(', '));
  return problems;
}

export interface ReleaseFiles {
  readonly apk: Uint8Array;
  readonly aab: Uint8Array;
  /** `aapt2 dump badging` and `aapt2 dump xmltree` of the APK. */
  readonly badging: string;
  readonly manifestTree: string;
  /** Model file name to SHA-256, from golden/models.lock.json. */
  readonly models: ReadonlyMap<string, string>;
  /** SHA-256 to path of every fixture file on disk. */
  readonly fixtures: ReadonlyMap<string, string>;
  /** Markers of every test-only surface in the release guard's registry. */
  readonly markers: readonly string[];
}

export function releaseProblems(files: ReleaseFiles, expected: Expected): string[] {
  const problems = badgingProblems(files.badging, expected);
  if (!files.manifestTree.includes('E: manifest')) problems.push('aapt2 printed no manifest');
  for (const permission of blockedAndroidPermissions(files.manifestTree)) problems.push(`blocked permission ${permission}`);

  const hashes = new Set<string>();
  let bundle: Uint8Array | undefined;
  let libraries = 0;
  for (const entry of listZipEntries(files.apk)) {
    if (entry.name.endsWith('/')) continue;
    const data = contents(files.apk, entry);
    const hash = sha256(data);
    hashes.add(hash);
    const fixture = files.fixtures.get(hash);
    if (fixture !== undefined) problems.push(`${entry.name} is the fixture ${fixture}`);
    if (entry.name === APK_BUNDLE) bundle = data;
    const where = nativeLibraryPath(entry.name);
    if (!where) continue;
    libraries += 1;
    let elf: ReturnType<typeof readElfLoadAligns> | Error;
    try {
      elf = readElfLoadAligns(data);
    } catch (error) {
      elf = error instanceof Error ? error : new Error(String(error));
    }
    const judged = judgeLibrary({ ...where, source: 'apk', origin: 'release APK', package: 'release APK', elf, entry });
    if (judged.verdict === 'fail') problems.push(`16 KB: ${judged.problem ?? judged.name}`);
  }
  if (libraries === 0) problems.push('the APK has no native library');
  if (files.models.size === 0) problems.push('the model lock lists no model');
  for (const [name, hash] of files.models) if (!hashes.has(hash)) problems.push(`model ${name} is missing or differs from the lock`);

  if (!bundle) {
    problems.push(`the APK has no ${APK_BUNDLE}`);
    return problems;
  }
  const text = Buffer.from(bundle);
  if (files.markers.length === 0) problems.push('the release guard lists no marker');
  for (const marker of files.markers) if (text.includes(marker)) problems.push(`test-only marker ${marker} is in the JavaScript`);
  problems.push(...bundledLicenceProblems(text, 'android'));

  const aabEntry = listZipEntries(files.aab).find((entry) => entry.name === AAB_BUNDLE);
  if (!aabEntry) problems.push(`the app bundle has no ${AAB_BUNDLE}`);
  else if (sha256(contents(files.aab, aabEntry)) !== sha256(bundle)) problems.push('the app bundle and the inspected APK have different JavaScript');
  return problems;
}
