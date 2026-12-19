// golden-android / golden-ios (research §5.1, §11): launches the test build in golden mode, waits
// for golden-results.json (10-minute budget), compares it with the references and writes
// artifacts/golden/<platform>/results.json, report.json and report.md.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenFinding, GoldenPlatform, GoldenResults, RgbaImage, ShareReferenceResults, StillOrientationResults } from '@facebreak/core';
import {
  buildReport,
  compare,
  compareReference,
  failLine,
  formatReportMarkdown,
  hexToBytes,
  jpegMetadata,
  maxChannelDifference,
  parseGoldenResults,
  parseShareReferenceResults,
  parseStillOrientationResults,
  REFERENCE_PIXEL_TOLERANCE,
  referenceCoverage,
  SHARE_REFERENCE_CASES,
  STILL_ORIENTATION_FIXTURES,
  STILL_ORIENTATION_MAX_DIFFERENCE,
  STILL_ORIENTATION_THUMB,
} from '@facebreak/core';
import sharp from 'sharp';

import type { CheckContext, CheckOutcome, CheckRunner } from '../types.ts';
import { readGoldenFiles, referenceSetFor } from './golden-inputs.ts';

export const GOLDEN_BUDGET_MS = 10 * 60_000;
export const POLL_INTERVAL_MS = 5_000;

/** Platform-neutral control of the device that runs the golden runner. */
export interface GoldenDriver {
  /** Boots or finds the device and installs the test build. */
  prepare(): Promise<void>;
  /** The device's primary ABI (after prepare), which picks the reference set; absent on iOS. */
  abi?(): Promise<string | undefined>;
  /** Removes a results file left from an earlier run. */
  clearResults(): Promise<void>;
  /** Launches the test build with mode=golden. */
  launchGolden(args: Readonly<Record<string, string>>): Promise<void>;
  /** The contents of golden-results.json, or undefined while it does not exist. */
  readResults(): Promise<string | undefined>;
}

export interface GoldenDeviceDeps {
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

function parsesAsJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** Findings for the pipeline level that could not run (research A-13), reported as not run. */
export function pipelineUnavailable(results: GoldenResults): boolean {
  return results.error?.startsWith('detector unavailable') ?? false;
}

export function createGoldenDeviceCheck(
  platform: GoldenPlatform,
  makeDriver: (ctx: CheckContext) => GoldenDriver,
  deps: GoldenDeviceDeps = {},
): CheckRunner {
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  return async (ctx: CheckContext): Promise<CheckOutcome> => {
    const outDir = join(ctx.artifactsDir, 'golden', platform);
    mkdirSync(outDir, { recursive: true });
    const { manifest, referenceSets } = readGoldenFiles(ctx.repoRoot);
    // Every manifest fixture must have a reference at its level in every set, so no level passes
    // by comparing nothing (FR-010, FR-012).
    for (const [set, refs] of Object.entries(referenceSets)) {
      const uncovered = referenceCoverage(manifest, refs);
      if (uncovered[0]) {
        const more = uncovered.length > 1 ? ` (+${uncovered.length - 1} more)` : '';
        const prefix = set === 'default' ? '' : `[${set} references] `;
        return { status: 'fail', reason: `${prefix}${uncovered[0].message}${more}` };
      }
    }
    const driver = makeDriver(ctx);
    let references;
    try {
      await driver.prepare();
      const abi = await driver.abi?.();
      const set = referenceSetFor(ctx.repoRoot, { platform, abi });
      references = referenceSets[set] ?? [];
      ctx.log(`[${ctx.id}] ${platform} device${abi ? ` (${abi})` : ''}: comparing with the ${set} references\n`);
      await driver.clearResults();
      await driver.launchGolden({ mode: 'golden', goldenLevel: 'all' });
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }

    const deadline = now() + GOLDEN_BUDGET_MS;
    let text: string | undefined;
    let partial: string | undefined;
    while (now() < deadline) {
      const read = await driver.readResults();
      // The app may still be writing the file: keep polling until it parses (010 A-46).
      if (read !== undefined && read.trim() !== '') {
        if (parsesAsJson(read)) {
          text = read;
          break;
        }
        partial = read;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    // Still unparseable at the deadline: report it as invalid below, with the file kept.
    text ??= partial;
    if (text === undefined) return { status: 'fail', reason: `golden run timed out after 10m (no golden-results.json on ${platform})` };

    writeFileSync(join(outDir, 'results.json'), text);
    let results: GoldenResults;
    try {
      results = parseGoldenResults(JSON.parse(text));
    } catch (error) {
      return { status: 'fail', reason: `golden-results.json is invalid: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`, details: [ctx.rel(join(outDir, 'results.json'))] };
    }

    const skipPipeline = pipelineUnavailable(results);
    const findings: GoldenFinding[] = references
      .filter((r) => !(skipPipeline && r.level === 'pipeline'))
      .flatMap((reference) => compare(reference, results.results, platform));
    const report = buildReport(platform, findings, skipPipeline ? null : results.error);
    writeFileSync(join(outDir, 'report.json'), `${JSON.stringify({ ...report, pipelineNotRun: skipPipeline ? results.error : null }, null, 2)}\n`);
    let markdown = formatReportMarkdown(report);
    if (skipPipeline) markdown = `NOT RUN  pipeline level: ${results.error ?? ''}\n\n${markdown}`;
    writeFileSync(join(outDir, 'report.md'), markdown);
    const details = [ctx.rel(join(outDir, 'report.md'))];

    const firstFail = report.findings.find((f) => f.status === 'fail');
    if (firstFail) {
      const failures = report.findings.filter((f) => f.status === 'fail').length;
      return { status: 'fail', reason: `${failLine(firstFail).replace(/^FAIL {2}/, '')}${failures > 1 ? ` (+${failures - 1} more)` : ''}`, details };
    }
    if (findings.length === 0) return { status: 'fail', reason: 'no golden references to compare (run npm run golden:record)', details };
    return { status: 'pass', ...(skipPipeline ? { reason: `pipeline level not run (${results.error ?? ''})` } : {}), details };
  };
}

// --- golden-device still mode (004 SC-005 device part; tasks T085) ---------------------------------

/** The still-orientation run prepares eight small images; well under a minute on a warm device. */
export const STILL_BUDGET_MS = 3 * 60_000;

export interface StillOrientationFinding {
  readonly fixtureId: string;
  readonly status: 'pass' | 'fail';
  readonly detail: string;
}

/** A 16 x 16 RGBA thumbnail (sharp, fit fill), the size both sides are compared at. */
export async function stillThumbnail(image: RgbaImage): Promise<Uint8Array> {
  const { width, height, data } = image;
  const out = await sharp(Buffer.from(data), { raw: { width, height, channels: 4 } })
    .resize(STILL_ORIENTATION_THUMB, STILL_ORIENTATION_THUMB, { fit: 'fill' })
    .raw()
    .toBuffer();
  return new Uint8Array(out);
}

/** The host reference: the committed fixture decoded upright by sharp's EXIF-aware rotate(). */
export async function hostUpright(repoRoot: string, fixtureId: string): Promise<RgbaImage> {
  const file = join(repoRoot, 'fixtures', 'synthetic', ...`${fixtureId}.jpg`.split('/'));
  const { data, info } = await sharp(file).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

/** Compares each device working copy with the host's upright decode of the same fixture. */
export async function compareStillOrientation(
  results: StillOrientationResults,
  reference: (fixtureId: string) => Promise<RgbaImage>,
): Promise<StillOrientationFinding[]> {
  const findings: StillOrientationFinding[] = [];
  for (const fixtureId of STILL_ORIENTATION_FIXTURES) {
    const entry = results.results.find((r) => r.fixtureId === fixtureId);
    if (!entry) {
      findings.push({ fixtureId, status: 'fail', detail: 'missing from the device results' });
      continue;
    }
    const expected = await reference(fixtureId);
    if (entry.width !== expected.width || entry.height !== expected.height) {
      findings.push({ fixtureId, status: 'fail', detail: `device ${entry.width}x${entry.height}, expected ${expected.width}x${expected.height} upright` });
      continue;
    }
    const difference = maxChannelDifference(await stillThumbnail({ width: entry.width, height: entry.height, data: hexToBytes(entry.rgbaHex) }), await stillThumbnail(expected));
    const status = difference <= STILL_ORIENTATION_MAX_DIFFERENCE ? 'pass' : 'fail';
    findings.push({ fixtureId, status, detail: `${entry.width}x${entry.height}, max channel difference ${difference} (limit ${STILL_ORIENTATION_MAX_DIFFERENCE})` });
  }
  return findings;
}

/**
 * golden-still-android / golden-still-ios: launches the test build with mode=golden goldenLevel=still,
 * waits for its golden-results.json and compares each prepared working copy with the host reference.
 * Writes artifacts/golden/<platform>-still/results.json and report.md.
 */
export function createStillOrientationCheck(
  platform: GoldenPlatform,
  makeDriver: (ctx: CheckContext) => GoldenDriver,
  deps: GoldenDeviceDeps & { readonly reference?: (repoRoot: string, fixtureId: string) => Promise<RgbaImage> } = {},
): CheckRunner {
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  const reference = deps.reference ?? hostUpright;
  return async (ctx: CheckContext): Promise<CheckOutcome> => {
    const outDir = join(ctx.artifactsDir, 'golden', `${platform}-still`);
    mkdirSync(outDir, { recursive: true });
    const driver = makeDriver(ctx);
    try {
      await driver.prepare();
      await driver.clearResults();
      await driver.launchGolden({ mode: 'golden', goldenLevel: 'still' });
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }
    const deadline = now() + STILL_BUDGET_MS;
    let text: string | undefined;
    while (now() < deadline) {
      const read = await driver.readResults();
      if (read !== undefined && read.trim() !== '' && parsesAsJson(read)) {
        text = read;
        break;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    if (text === undefined) return { status: 'fail', reason: `still orientation run timed out after ${STILL_BUDGET_MS / 60_000}m (no golden-results.json on ${platform})` };
    writeFileSync(join(outDir, 'results.json'), text);
    const details = [ctx.rel(join(outDir, 'results.json'))];
    let results: StillOrientationResults;
    try {
      results = parseStillOrientationResults(JSON.parse(text));
    } catch (error) {
      return { status: 'fail', reason: `golden-results.json is not a still-orientation result: ${error instanceof Error ? error.message : String(error)}`, details };
    }
    if (results.error !== null) return { status: 'fail', reason: `the device run failed: ${results.error}`, details };
    let findings: StillOrientationFinding[];
    try {
      findings = await compareStillOrientation(results, (fixtureId) => reference(ctx.repoRoot, fixtureId));
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error), details };
    }
    const markdown = [`# Still orientation (${platform})`, '', ...findings.map((f) => `${f.status.toUpperCase().padEnd(4)}  ${f.fixtureId}: ${f.detail}`), ''].join('\n');
    writeFileSync(join(outDir, 'report.md'), markdown);
    details.unshift(ctx.rel(join(outDir, 'report.md')));
    const failures = findings.filter((f) => f.status === 'fail');
    const first = failures[0];
    if (first) return { status: 'fail', reason: `${first.fixtureId}: ${first.detail}${failures.length > 1 ? ` (+${failures.length - 1} more)` : ''}`, details };
    return { status: 'pass', details };
  };
}

// --- golden-device share mode (005 SC-003, FR-017; research §12; tasks T076) ----------------------

/** The share reference run composes six images; well under a minute on a warm device. */
export const SHARE_BUDGET_MS = 3 * 60_000;
/** The device results, kept for `npm run golden:record-share -- --from <artifact dir>`. */
export const SHARE_RESULTS_FILE = 'share-results.json';

export interface ShareReferenceFinding {
  readonly caseId: string;
  readonly status: 'pass' | 'fail';
  readonly detail: string;
}

/** golden/references/share/<platform>/<case>.png */
export function shareReferencePath(repoRoot: string, platform: GoldenPlatform, caseId: string): string {
  return join(repoRoot, 'golden', 'references', 'share', platform, `${caseId}.png`);
}

/** Decodes any image sharp reads (JPEG from the device, PNG reference) to RGBA. */
export async function decodeRgba(input: Buffer | string): Promise<RgbaImage> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

/** Compares each device JPEG with its committed reference, and fails any JPEG with EXIF/GPS/XMP. */
export async function compareShareReferences(
  results: ShareReferenceResults,
  platform: GoldenPlatform,
  reference: (caseId: string) => Promise<RgbaImage | undefined>,
): Promise<ShareReferenceFinding[]> {
  const findings: ShareReferenceFinding[] = [];
  for (const c of SHARE_REFERENCE_CASES) {
    const entry = results.results.find((r) => r.caseId === c.id);
    if (!entry) {
      findings.push({ caseId: c.id, status: 'fail', detail: 'missing from the device results' });
      continue;
    }
    const jpeg = Buffer.from(entry.jpegBase64, 'base64');
    let meta: { exif: boolean; xmp: boolean };
    try {
      meta = jpegMetadata(new Uint8Array(jpeg));
    } catch (error) {
      findings.push({ caseId: c.id, status: 'fail', detail: `not a JPEG: ${error instanceof Error ? error.message : String(error)}` });
      continue;
    }
    if (entry.exif || meta.exif || meta.xmp) {
      findings.push({ caseId: c.id, status: 'fail', detail: 'the shared JPEG carries EXIF/GPS/XMP metadata (FR-017)' });
      continue;
    }
    const actual = await decodeRgba(jpeg);
    const expected = await reference(c.id);
    if (!expected) {
      findings.push({ caseId: c.id, status: 'fail', detail: `no reference for ${c.id} (golden/references/share/${platform}/${c.id}.png; record with npm run golden:record-share)` });
      continue;
    }
    const comparison = compareReference(actual, expected);
    findings.push({
      caseId: c.id,
      status: comparison.pass ? 'pass' : 'fail',
      detail: comparison.reason ?? `${actual.width}x${actual.height}, ${(comparison.differentRatio * 100).toFixed(2)} % of pixels differ by more than ${REFERENCE_PIXEL_TOLERANCE}`,
    });
  }
  return findings;
}

async function committedReference(repoRoot: string, platform: GoldenPlatform, caseId: string): Promise<RgbaImage | undefined> {
  const path = shareReferencePath(repoRoot, platform, caseId);
  return existsSync(path) ? decodeRgba(path) : undefined;
}

/**
 * golden-share-android / golden-share-ios: launches the test build with mode=golden goldenLevel=share,
 * waits for its golden-results.json and compares each shared JPEG with
 * golden/references/share/<platform>/<case>.png (research §12). Writes
 * artifacts/golden/<platform>/share/share-results.json, <case>.jpg and report.md.
 */
export function createShareReferenceCheck(
  platform: GoldenPlatform,
  makeDriver: (ctx: CheckContext) => GoldenDriver,
  deps: GoldenDeviceDeps & { readonly reference?: (repoRoot: string, platform: GoldenPlatform, caseId: string) => Promise<RgbaImage | undefined> } = {},
): CheckRunner {
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  const reference = deps.reference ?? committedReference;
  return async (ctx: CheckContext): Promise<CheckOutcome> => {
    const outDir = join(ctx.artifactsDir, 'golden', platform, 'share');
    mkdirSync(outDir, { recursive: true });
    const driver = makeDriver(ctx);
    try {
      await driver.prepare();
      await driver.clearResults();
      await driver.launchGolden({ mode: 'golden', goldenLevel: 'share' });
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }
    const deadline = now() + SHARE_BUDGET_MS;
    let text: string | undefined;
    while (now() < deadline) {
      const read = await driver.readResults();
      if (read !== undefined && read.trim() !== '' && parsesAsJson(read)) {
        text = read;
        break;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    if (text === undefined) return { status: 'fail', reason: `share reference run timed out after ${SHARE_BUDGET_MS / 60_000}m (no golden-results.json on ${platform})` };
    writeFileSync(join(outDir, SHARE_RESULTS_FILE), text);
    const details = [ctx.rel(join(outDir, SHARE_RESULTS_FILE))];
    let results: ShareReferenceResults;
    try {
      results = parseShareReferenceResults(JSON.parse(text));
    } catch (error) {
      return { status: 'fail', reason: `golden-results.json is not a share-reference result: ${error instanceof Error ? error.message : String(error)}`, details };
    }
    if (results.error !== null) return { status: 'fail', reason: `the device run failed: ${results.error}`, details };
    for (const entry of results.results) writeFileSync(join(outDir, `${entry.caseId}.jpg`), Buffer.from(entry.jpegBase64, 'base64'));
    let findings: ShareReferenceFinding[];
    try {
      findings = await compareShareReferences(results, platform, (caseId) => reference(ctx.repoRoot, platform, caseId));
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error), details };
    }
    const markdown = [`# Share references (${platform})`, '', ...findings.map((f) => `${f.status.toUpperCase().padEnd(4)}  ${f.caseId}: ${f.detail}`), ''].join('\n');
    writeFileSync(join(outDir, 'report.md'), markdown);
    details.unshift(ctx.rel(join(outDir, 'report.md')));
    const failures = findings.filter((f) => f.status === 'fail');
    const first = failures[0];
    if (first) return { status: 'fail', reason: `${first.caseId}: ${first.detail}${failures.length > 1 ? ` (+${failures.length - 1} more)` : ''}`, details };
    return { status: 'pass', details };
  };
}
