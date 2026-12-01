// Turns artifacts/verify/summary.json into a $GITHUB_STEP_SUMMARY table and workflow annotations
// (contracts/ci-gate.md): one ::error per failed check and one ::warning per flaky check.
// `node scripts/ci/step-summary.ts [title]`
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { NativeLibraryReport, TimingsFile, VerifyRun } from '@facebreak/core';
import { formatDuration, timingsLine } from '@facebreak/core';

const escapeCell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
// Workflow commands need %, CR and LF escaped in the message.
const escapeCommand = (text: string) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

export function summaryMarkdown(run: VerifyRun, title = 'Verify'): string {
  const lines = [
    `## ${title} (${run.mode}) - ${run.host.os}`,
    '',
    '| Check | Status | Time | Details |',
    '|-------|--------|------|---------|',
    ...run.checks.map((c) => {
      const status = c.status === 'fail' ? '**FAIL**' : c.status;
      const time = c.status === 'not-run' ? '' : formatDuration(c.durationMs);
      const details = [c.reason, c.details[0] ? `\`${c.details[0]}\`` : undefined].filter(Boolean).join(' ');
      return `| ${c.id} | ${status} | ${time} | ${escapeCell(details)} |`;
    }),
    '',
    `Exit code: ${run.exitCode}`,
    '',
  ];
  return lines.join('\n');
}

/** One line for the 16 KB check's report (009 contracts/native-16kb.md, Outputs). */
export function nativeLine(report: Pick<NativeLibraryReport, 'libraries' | 'abis' | 'verdict'>): string {
  return `native-16kb: ${report.libraries.length} libraries, ${report.abis.join(' ') || 'no ABIs'}, ${report.verdict}`;
}

export interface CcacheStats {
  readonly hits: number;
  readonly misses: number;
}

/** Hits and misses from `ccache --show-stats --verbose` (the first, overall Hits and Misses lines). */
export function parseCcacheStats(output: string): CcacheStats | undefined {
  const hits = /^\s*Hits:\s+(\d+)/m.exec(output);
  const misses = /^\s*Misses:\s+(\d+)/m.exec(output);
  if (!hits?.[1] || !misses?.[1]) return undefined;
  return { hits: Number(hits[1]), misses: Number(misses[1]) };
}

/** The step-summary line for the iOS compiler cache (009 FR-040). */
export function ccacheLine(stats: CcacheStats, restored: boolean): string {
  const calls = stats.hits + stats.misses;
  const rate = calls === 0 ? 0 : (100 * stats.hits) / calls;
  return `iOS ccache: ${stats.hits} hits, ${stats.misses} misses (${rate.toFixed(1)}%), cache ${restored ? 'restored' : 'missed'}`;
}

/** E2E artifact folders and their summary labels (010 contracts/flow-timings.md). */
export const TIMINGS_DIRS: readonly (readonly [string, string])[] = [
  ['android', 'Android'],
  ['android-16kb', 'Android 16 KB'],
  ['ios', 'iOS'],
];

/** One line per artifacts/e2e/<dir>/timings.json present; none when no E2E check ran. */
export function flowTimingsLines(artifactsDir: string): string[] {
  return TIMINGS_DIRS.flatMap(([dir, label]) => {
    const path = join(artifactsDir, 'e2e', dir, 'timings.json');
    if (!existsSync(path)) return [];
    try {
      return [timingsLine(label, JSON.parse(readFileSync(path, 'utf8')) as TimingsFile)];
    } catch {
      return [`${label} flows: timings.json unreadable`];
    }
  });
}

export function annotations(run: VerifyRun): string[] {
  return run.checks.flatMap((c) => {
    if (c.status !== 'fail' && c.status !== 'flaky') return [];
    const kind = c.status === 'fail' ? 'error' : 'warning';
    const message = `${c.reason ?? c.status}${c.details[0] ? ` (details: ${c.details[0]})` : ''}`;
    return [`::${kind} title=verify ${c.id}::${escapeCommand(message)}`];
  });
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const path = join(repoRoot, 'artifacts', 'verify', 'summary.json');
  const title = process.argv[2] ?? 'Verify';
  if (!existsSync(path)) {
    console.log(`::error title=verify::${title}: artifacts/verify/summary.json was not written (the verify command did not finish)`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\nNo summary: the verify command did not finish.\n`);
  } else {
    const run = JSON.parse(readFileSync(path, 'utf8')) as VerifyRun;
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summaryMarkdown(run, title));
    const nativeReportPath = join(repoRoot, 'artifacts', 'verify', 'native-16kb', 'report.json');
    if (existsSync(nativeReportPath)) {
      const line = nativeLine(JSON.parse(readFileSync(nativeReportPath, 'utf8')) as NativeLibraryReport);
      console.log(line);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
    }
    for (const line of annotations(run)) console.log(line);
  }
  for (const line of flowTimingsLines(join(repoRoot, 'artifacts'))) {
    console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}

`);
  }
  // The iOS job saves `ccache --show-stats --verbose` to CCACHE_STATS_FILE (009 FR-040).
  const statsFile = process.env.CCACHE_STATS_FILE;
  if (statsFile && existsSync(statsFile)) {
    const stats = parseCcacheStats(readFileSync(statsFile, 'utf8'));
    if (stats) {
      const line = ccacheLine(stats, process.env.CCACHE_RESTORED === 'true');
      console.log(line);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
    }
  }
}
