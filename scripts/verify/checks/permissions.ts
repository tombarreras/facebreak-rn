// permissions-android / permissions-ios (004 SC-006, contracts/test-launch.md § Verify checks; FR-003,
// FR-023): the built test app asks for no photo-library, media or microphone permission.
// - Android: `aapt2 dump xmltree --file AndroidManifest.xml <test APK>` lists no blocked
//   `uses-permission`;
// - iOS: the simulator build's Info.plist has no NSPhotoLibraryUsageDescription or
//   NSPhotoLibraryAddUsageDescription.
// A missing build artefact or tool is a failure with a reason, never a pass.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { CheckContext, CheckOutcome } from '../types.ts';
import { testApkPath } from './build-android.ts';
import { derivedDataPath, findApp } from './build-ios.ts';
import { exited } from './tool.ts';

/** The Android permissions the app must never declare (app.config.ts BLOCKED_ANDROID_PERMISSIONS). */
export const BLOCKED_ANDROID_PERMISSIONS = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
  'android.permission.ACCESS_MEDIA_LOCATION',
  'android.permission.RECORD_AUDIO',
] as const;

/** The iOS Info.plist keys the app must never have. */
export const BLOCKED_PLIST_KEYS = ['NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription'] as const;

const TOOL_TIMEOUT_MS = 2 * 60_000;

/** The `uses-permission` names in an `aapt2 dump xmltree` of AndroidManifest.xml. */
export function manifestPermissions(xmltree: string): string[] {
  const names: string[] = [];
  let inPermission = false;
  for (const line of xmltree.split(/\r?\n/)) {
    const element = /^\s*E: ([\w-]+)/.exec(line);
    if (element) {
      inPermission = element[1] === 'uses-permission' || element[1] === 'uses-permission-sdk-23';
      continue;
    }
    if (!inPermission) continue;
    const name = /A: (?:http:\/\/schemas\.android\.com\/apk\/res\/android:)?(?:android:)?name\(0x01010003\)="([^"]+)"/.exec(line) ?? /A: [^ ]*name[^=]*="([^"]+)"/.exec(line);
    if (name?.[1]) names.push(name[1]);
  }
  return names;
}

/** Blocked permissions declared in the manifest dump, in BLOCKED_ANDROID_PERMISSIONS order. */
export function blockedAndroidPermissions(xmltree: string): string[] {
  const declared = new Set(manifestPermissions(xmltree));
  return BLOCKED_ANDROID_PERMISSIONS.filter((p) => declared.has(p));
}

/** Blocked keys present in an XML Info.plist (`plutil -convert xml1`). */
export function blockedPlistKeys(plistXml: string): string[] {
  return BLOCKED_PLIST_KEYS.filter((key) => new RegExp(`<key>\\s*${key}\\s*</key>`).test(plistXml));
}

/** The newest aapt2 under the SDK's build-tools, or undefined. */
export function findAapt2(sdk: string | undefined, list: (dir: string) => string[] = (d) => (existsSync(d) ? readdirSync(d) : [])): string | undefined {
  if (!sdk) return undefined;
  const dir = join(sdk, 'build-tools');
  const versions = list(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const version of versions) {
    for (const name of ['aapt2', 'aapt2.exe']) {
      const path = join(dir, version, name);
      if (existsSync(path)) return path;
    }
  }
  return undefined;
}

export async function permissionsAndroid(ctx: CheckContext, deps: { readonly aapt2?: string } = {}): Promise<CheckOutcome> {
  const apk = testApkPath(ctx.artifactsDir);
  if (!existsSync(apk))
    return {
      status: 'fail',
      reason: `no test APK at ${ctx.rel(apk)}: build-android must run first`,
    };
  const aapt2 = deps.aapt2 ?? findAapt2(ctx.host.androidSdk);
  if (!aapt2)
    return {
      status: 'fail',
      reason: 'aapt2 not found in the Android SDK build-tools (set ANDROID_HOME)',
    };
  const dump = await ctx.run(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk], { timeoutMs: TOOL_TIMEOUT_MS });
  if (dump.exitCode !== 0)
    return {
      status: 'fail',
      reason: `aapt2 dump xmltree ${exited(dump.exitCode, dump.timedOut, dump.spawnError)}`,
    };
  if (!dump.output.includes('E: manifest')) return { status: 'fail', reason: 'aapt2 printed no manifest' };
  const blocked = blockedAndroidPermissions(dump.output);
  if (blocked.length > 0)
    return {
      status: 'fail',
      reason: `the test APK declares ${blocked.join(', ')} (SC-006)`,
    };
  ctx.log(`[permissions-android] ${manifestPermissions(dump.output).join(', ')}\n`);
  return { status: 'pass', details: [ctx.rel(apk)] };
}

export async function permissionsIos(ctx: CheckContext, deps: { readonly list?: (dir: string) => string[] } = {}): Promise<CheckOutcome> {
  const app = findApp(join(derivedDataPath(ctx.artifactsDir), 'Build', 'Products', 'Release-iphonesimulator'), deps.list);
  if (!app)
    return {
      status: 'fail',
      reason: 'no simulator .app: build-ios must run first',
    };
  const plist = join(app, 'Info.plist');
  const xml = await ctx.run('plutil', ['-convert', 'xml1', '-o', '-', plist], {
    timeoutMs: TOOL_TIMEOUT_MS,
  });
  if (xml.exitCode !== 0)
    return {
      status: 'fail',
      reason: `plutil ${exited(xml.exitCode, xml.timedOut, xml.spawnError)} for ${ctx.rel(plist)}`,
    };
  if (!xml.output.includes('<plist'))
    return {
      status: 'fail',
      reason: `plutil printed no plist for ${ctx.rel(plist)}`,
    };
  const blocked = blockedPlistKeys(xml.output);
  if (blocked.length > 0)
    return {
      status: 'fail',
      reason: `Info.plist has ${blocked.join(', ')} (SC-006)`,
    };
  return { status: 'pass', details: [ctx.rel(plist)] };
}
