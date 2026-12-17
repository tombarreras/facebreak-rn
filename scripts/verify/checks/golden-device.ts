// golden-android / golden-ios (research §5.1, §11): launches the test build in golden mode, waits
// for golden-results.json (10-minute budget), compares it with the references and writes
// artifacts/golden/<platform>/results.json, report.json and report.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenFinding, GoldenPlatform, GoldenResults } from '@facebreak/core';
import { buildReport, compare, failLine, formatReportMarkdown, parseGoldenResults, referenceCoverage } from '@facebreak/core';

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
