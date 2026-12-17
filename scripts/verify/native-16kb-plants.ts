// `node scripts/verify/native-16kb-plants.ts` (010 research R-3, contracts/ci-validation.md): plants
// three 16 KB defects in copies of the test APK, runs the native-16kb check on each copy (as the release
// package, FACEBREAK_RELEASE_PACKAGE) and writes artifacts/verify/native-16kb/plants.md. Exit 1 when a
// plant is not reported as `fail` with its expected text. Run in CI's android-build job on manual runs
// only (`plants_16kb`); the copies live in $RUNNER_TEMP and are deleted at the end.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

import { entryData, firstSixtyFourBitLibrary, listZipEntries, plantAlignment, ZIP_STORED } from '@facebreak/core';

import { detectHost } from './host.ts';
import { runCommand } from './run-command.ts';
import { testApkPath } from './checks/build-android.ts';
import type { AarRef } from './checks/native-16kb.ts';
import { gradleAarListing, native16kb } from './checks/native-16kb.ts';
import type { CheckContext, CheckOutcome } from './types.ts';

export interface Plant {
  readonly name: string;
  /** Text the check's reason must contain. */
  readonly expected: string;
  readonly make: (apk: Uint8Array) => Uint8Array;
}

export interface PlantResult {
  readonly plant: string;
  readonly expected: string;
  readonly status: string;
  readonly reason: string;
  readonly caught: boolean;
}

interface CentralRecord {
  readonly name: string;
  /** The raw central directory record. */
  readonly raw: Uint8Array;
}

const MAX16 = 0xffff;
const MAX32 = 0xffffffff;

/** The raw central directory records and the end-of-central-directory record of a (non-ZIP64) ZIP. */
function centralDirectory(bytes: Uint8Array): { records: CentralRecord[]; eocd: number; cdOffset: number } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - MAX16); at--) {
    if (dv.getUint32(at, true) === 0x06054b50) {
      eocd = at;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a ZIP file (no end of central directory record)');
  const count = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (count === MAX16 || cdOffset === MAX32) throw new Error('ZIP64 archives are not supported by the plant script');
  const records: CentralRecord[] = [];
  let at = cdOffset;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(at, true) !== 0x02014b50) throw new Error(`bad central directory entry ${i}`);
    const length = 46 + dv.getUint16(at + 28, true) + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + dv.getUint16(at + 28, true)));
    records.push({ name, raw: bytes.slice(at, at + length) });
    at += length;
  }
  return { records, eocd, cdOffset };
}

/**
 * Rewrites the central directory, keeping every entry's data where it is (so the other libraries stay
 * 16 KB-aligned). `appended` local entries are written after the existing data, before the new
 * central directory.
 */
function rebuild(bytes: Uint8Array, records: readonly CentralRecord[], appended: readonly Uint8Array[] = []): Uint8Array {
  const { eocd, cdOffset } = centralDirectory(bytes);
  const head = bytes.subarray(0, cdOffset);
  const appendedLength = appended.reduce((n, a) => n + a.length, 0);
  const cdSize = records.reduce((n, r) => n + r.raw.length, 0);
  const tail = bytes.slice(eocd);
  const tdv = new DataView(tail.buffer);
  tdv.setUint16(8, records.length, true);
  tdv.setUint16(10, records.length, true);
  tdv.setUint32(12, cdSize, true);
  tdv.setUint32(16, cdOffset + appendedLength, true);
  const out = new Uint8Array(head.length + appendedLength + cdSize + tail.length);
  let at = 0;
  for (const part of [head, ...appended, ...records.map((r) => r.raw), tail]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function targetLibrary(apk: Uint8Array) {
  const entry = firstSixtyFourBitLibrary(listZipEntries(apk));
  if (!entry) throw new Error('no 64-bit lib/<abi>/*.so in the APK to plant');
  if (entry.method !== ZIP_STORED) throw new Error(`${entry.name} is already stored compressed; cannot plant in place`);
  return entry;
}

/** Plant 1: the first 64-bit library's PT_LOAD segments aligned to 4096, patched in place. */
export function plantP4096(apk: Uint8Array): Uint8Array {
  const entry = targetLibrary(apk);
  const copy = new Uint8Array(apk);
  copy.set(plantAlignment(entryData(apk, entry), 4096), entry.dataOffset);
  return copy;
}

/** Plant 2: the same library re-written DEFLATED (a new local entry; the central record points to it). */
export function plantDeflated(apk: Uint8Array): Uint8Array {
  const entry = targetLibrary(apk);
  const data = entryData(apk, entry);
  const deflated = new Uint8Array(deflateRawSync(data));
  const { records, cdOffset } = centralDirectory(apk);
  const name = new TextEncoder().encode(entry.name);
  const local = new Uint8Array(30 + name.length + deflated.length);
  const ldv = new DataView(local.buffer);
  const crc = crc32(data) >>> 0;
  ldv.setUint32(0, 0x04034b50, true);
  ldv.setUint16(4, 20, true);
  ldv.setUint16(8, 8, true);
  ldv.setUint32(14, crc, true);
  ldv.setUint32(18, deflated.length, true);
  ldv.setUint32(22, data.length, true);
  ldv.setUint16(26, name.length, true);
  local.set(name, 30);
  local.set(deflated, 30 + name.length);
  const updated = records.map((r) => {
    if (r.name !== entry.name) return r;
    const raw = new Uint8Array(r.raw);
    const cdv = new DataView(raw.buffer);
    cdv.setUint16(10, 8, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, deflated.length, true);
    cdv.setUint32(24, data.length, true);
    cdv.setUint32(42, cdOffset, true);
    return { name: r.name, raw };
  });
  return rebuild(apk, updated, [local]);
}

/** Plant 3: every lib/ entry removed from the central directory. */
export function plantNoLib(apk: Uint8Array): Uint8Array {
  const { records } = centralDirectory(apk);
  return rebuild(apk, records.filter((r) => !r.name.startsWith('lib/')));
}

export const PLANTS: readonly Plant[] = [
  { name: 'p_align 4096', expected: 'segment alignment 4096 < 16384', make: plantP4096 },
  { name: 'deflated', expected: 'stored compressed in', make: plantDeflated },
  { name: 'no lib/', expected: 'no native libraries found in', make: plantNoLib },
];

export function plantsMarkdown(results: readonly PlantResult[]): string {
  const cell = (t: string) => t.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  return [
    '# native-16kb planted failures (009 SC-001, 010 R-3)',
    '',
    '| plant | expected | status | reason |',
    '|-------|----------|--------|--------|',
    ...results.map((r) => `| ${cell(r.plant)} | ${cell(r.expected)} | ${r.caught ? r.status : `**${r.status} (not caught)**`} | ${cell(r.reason)} |`),
    '',
  ].join('\n');
}

export interface PlantRunOptions {
  readonly repoRoot: string;
  /** Where plants.md goes (artifacts/). */
  readonly artifactsDir: string;
  /** Scratch space for the copies ($RUNNER_TEMP in CI); deleted at the end. */
  readonly workDir: string;
  readonly env: NodeJS.ProcessEnv;
  /** Builds the native-16kb context for a scratch artifacts directory and environment. */
  readonly context: (artifactsDir: string, env: NodeJS.ProcessEnv) => CheckContext;
  /** The resolved AARs (listed once, shared by the three runs). */
  readonly listAars?: (ctx: CheckContext) => Promise<AarRef[] | string>;
  readonly check?: (ctx: CheckContext, listAars: (ctx: CheckContext) => Promise<AarRef[] | string>) => Promise<CheckOutcome>;
  readonly plants?: readonly Plant[];
}

export async function runPlants(options: PlantRunOptions): Promise<{ results: PlantResult[]; exitCode: 0 | 1; markdown: string }> {
  const apkPath = testApkPath(options.artifactsDir);
  const apk = new Uint8Array(readFileSync(apkPath));
  const work = mkdtempSync(join(options.workDir, 'native-16kb-plants-'));
  const results: PlantResult[] = [];
  try {
    // The check also inspects the (unplanted) test APK; a scratch artifacts dir keeps the real
    // native-16kb report of this job untouched.
    const scratchArtifacts = join(work, 'artifacts');
    mkdirSync(dirname(testApkPath(scratchArtifacts)), { recursive: true });
    copyFileSync(apkPath, testApkPath(scratchArtifacts));
    let aars: Promise<AarRef[] | string> | undefined;
    const listAars = (ctx: CheckContext) => (aars ??= (options.listAars ?? gradleAarListing)(ctx));
    for (const [i, plant] of (options.plants ?? PLANTS).entries()) {
      const copy = join(work, `planted-${i + 1}.apk`);
      let outcome: { readonly status: string; readonly reason?: string | undefined };
      try {
        writeFileSync(copy, plant.make(apk));
        const ctx = options.context(scratchArtifacts, { ...options.env, FACEBREAK_RELEASE_PACKAGE: copy });
        outcome = await (options.check ?? ((c, l) => native16kb(c, { listAars: l })))(ctx, listAars);
      } catch (error) {
        outcome = { status: 'error', reason: `plant or check crashed: ${error instanceof Error ? error.message : String(error)}` };
      }
      const reason = outcome.reason ?? '';
      results.push({ plant: plant.name, expected: plant.expected, status: outcome.status, reason, caught: outcome.status === 'fail' && reason.includes(plant.expected) });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const markdown = plantsMarkdown(results);
  const dir = join(options.artifactsDir, 'verify', 'native-16kb');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plants.md'), markdown);
  return { results, exitCode: results.every((r) => r.caught) ? 0 : 1, markdown };
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const host = detectHost();
  const env = process.env;
  const rel = (path: string) => relative(repoRoot, path).split(sep).join('/');
  const context = (artifactsDir: string, ctxEnv: NodeJS.ProcessEnv): CheckContext => {
    const logPath = join(artifactsDir, 'verify', 'native-16kb.log');
    mkdirSync(dirname(logPath), { recursive: true });
    return {
      id: 'native-16kb',
      repoRoot,
      artifactsDir,
      logPath,
      logRelPath: rel(logPath),
      host,
      mode: 'full',
      env: ctxEnv,
      ci: Boolean(ctxEnv.CI),
      log: (text) => process.stdout.write(text),
      rel,
      run: (command, args, runOptions) => runCommand(command, args, { cwd: repoRoot, env: ctxEnv, ...runOptions, logPath }),
    };
  };
  runPlants({ repoRoot, artifactsDir: join(repoRoot, 'artifacts'), workDir: env.RUNNER_TEMP ?? tmpdir(), env, context }).then(
    ({ markdown, exitCode }) => {
      console.log(markdown);
      process.exitCode = exitCode;
    },
    (error: unknown) => {
      console.error(`native-16kb-plants failed: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    },
  );
}
