// golden-android / golden-ios (research §5.1, §11): launches the test build in golden mode, waits
// for golden-results.json (10-minute budget), compares it with the references and writes
// artifacts/golden/<platform>/results.json, report.json and report.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenFinding, GoldenPlatform, GoldenResults, RgbaImage, StillOrientationResults } from '@facebreak/core';
import {
  buildReport,
  compare,
  failLine,
  formatReportMarkdown,
  hexToBytes,
  maxChannelDifference,
  parseGoldenResults,
  parseStillOrientationResults,
  referenceCoverage,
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
