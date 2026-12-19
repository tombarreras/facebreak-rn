// The built-app licence assertion (007 contracts/licenses-build.md § Built-app assertion; A-32).
// The release bundle is Hermes bytecode, so the licence list's strings sit in its string table rather
// than as JSON text. The assertion therefore looks for strings only a native build's list has: the
// native input in `generatedFrom` (the Gradle report or the Pods acknowledgements) and at least one
// entry ID of that platform's `source`. A js-only list (prepare) has neither, so it fails.
//
//   node scripts/licenses/assert-bundled.ts <app.apk | App.app> <android|ios>
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

export type BundledPlatform = 'android' | 'ios';

const PLATFORM_INPUT: Readonly<Record<BundledPlatform, RegExp>> = {
  android: /build\/facebreak\/maven-deps\.json/,
  ios: /-acknowledgements\.plist/,
};

/** Entry IDs: `android:<group>:<artifact>@<version>` and `ios:<pod>@<version>` (lower-cased). */
const PLATFORM_ENTRY: Readonly<Record<BundledPlatform, RegExp>> = {
  android: /android:[a-z0-9._-]+:[a-z0-9._-]+@[0-9a-z]/,
  ios: /ios:[a-z0-9._+-]+@[0-9a-z]/,
};

/** Problems with the licence list embedded in a bundle (empty when it is the platform's list). */
export function bundledLicenceProblems(bundle: Buffer | string, platform: BundledPlatform): string[] {
  const text = typeof bundle === 'string' ? bundle : bundle.toString('latin1');
  const problems: string[] = [];
  if (!PLATFORM_INPUT[platform].test(text)) problems.push(`the bundled licence list was not generated for ${platform} (no ${platform} input in generatedFrom; js-only list?)`);
  if (!PLATFORM_ENTRY[platform].test(text)) problems.push(`the bundled licence list has no ${platform} entry`);
  return problems;
}

/** One entry of a ZIP archive (an APK), or undefined. Handles stored and deflated entries. */
export function readZipEntry(zip: Buffer, name: string): Buffer | undefined {
  // End of central directory: signature 0x06054b50, within the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i -= 1) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a ZIP archive');
  const entries = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < entries; n += 1) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('corrupt ZIP central directory');
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const entryName = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (entryName === name) {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const data = zip.subarray(start, start + compressedSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported ZIP compression method ${method} for ${name}`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return undefined;
}

/** The JS bundle of a built app: assets/index.android.bundle in an APK, main.jsbundle in an .app. */
export function readAppBundle(appPath: string, platform: BundledPlatform): Buffer {
  if (platform === 'android') {
    const bundle = readZipEntry(readFileSync(appPath), 'assets/index.android.bundle');
    if (!bundle) throw new Error(`${appPath} has no assets/index.android.bundle`);
    return bundle;
  }
  const file = statSync(appPath).isDirectory() ? join(appPath, 'main.jsbundle') : appPath;
  if (!existsSync(file)) throw new Error(`${appPath} has no main.jsbundle`);
  return readFileSync(file);
}

/** Problems for a built app, including an unreadable bundle. */
export function assertBundled(appPath: string, platform: BundledPlatform): string[] {
  try {
    return bundledLicenceProblems(readAppBundle(appPath, platform), platform);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

if (import.meta.main) {
  const [appPath, platform] = process.argv.slice(2);
  if (!appPath || (platform !== 'android' && platform !== 'ios')) {
    console.error('usage: node scripts/licenses/assert-bundled.ts <app.apk | App.app> <android|ios>');
    process.exit(2);
  }
  const problems = assertBundled(appPath, platform);
  for (const problem of problems) console.error(`assert-bundled: ${problem}`);
  if (problems.length === 0) console.log(`assert-bundled: ${platform} licence list present`);
  process.exit(problems.length === 0 ? 0 : 1);
}
