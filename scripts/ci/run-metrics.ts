// `node scripts/ci/run-metrics.ts --runs <id>[,<id>…] [--out <file>]` (010 research R-7,
// contracts/ci-validation.md "Run metrics"): reads each run's job list, the android-build and ios job
// logs and the verify-ios artifact's timings.json with `gh` (about 6 requests per run; never polls),
// and prints the SC-005, SC-007 and US4 Markdown tables for 009 research.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { CountedRun, GhRun, RunInputs, TimingsFile } from '@facebreak/core';
import { countedRun, sc005Table, sc007Table, us4Table } from '@facebreak/core';

export type Gh = (args: readonly string[]) => { readonly status: number | null; readonly stdout: string };

const defaultGh: Gh = (args) => {
  const r = spawnSync('gh', [...args], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout ?? '' };
};

/** The first `<…>/ios/timings.json` under a downloaded artifact folder. */
export function findIosTimings(dir: string): string | undefined {
  if (!existsSync(dir)) return undefined;
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      const found = findIosTimings(path);
      if (found) return found;
    } else if (name === 'timings.json' && /[\\/]ios$/.test(dir)) return path;
  }
  return undefined;
}

/** Everything `countedRun` needs for one run; unreadable parts are left undefined. */
export function readRun(runId: string, gh: Gh = defaultGh, workDir: string = tmpdir()): RunInputs | undefined {
  const view = gh(['run', 'view', runId, '--json', 'databaseId,createdAt,headSha,event,status,conclusion,jobs']);
  if (view.status !== 0) return undefined;
  let run: GhRun;
  try {
    run = JSON.parse(view.stdout) as GhRun;
  } catch {
    return undefined;
  }
  const log = (jobName: string) => {
    const job = run.jobs.find((j) => j.name === jobName);
    if (!job) return undefined;
    const r = gh(['run', 'view', runId, '--log', '--job', String(job.databaseId)]);
    return r.status === 0 ? r.stdout : undefined;
  };
  const androidBuildLog = log('android-build');
  const iosLog = log('ios');
  let iosTimings: TimingsFile | undefined;
  const dir = mkdtempSync(join(workDir, `run-metrics-${runId}-`));
  try {
    if (gh(['run', 'download', runId, '-n', 'verify-ios', '-D', dir]).status === 0) {
      const file = findIosTimings(dir);
      if (file) iosTimings = JSON.parse(readFileSync(file, 'utf8')) as TimingsFile;
    }
  } catch {
    iosTimings = undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return {
    run,
    ...(androidBuildLog !== undefined ? { androidBuildLog } : {}),
    ...(iosLog !== undefined ? { iosLog } : {}),
    ...(iosTimings ? { iosTimings } : {}),
  };
}

export function metricsMarkdown(runIds: readonly string[], gh: Gh = defaultGh, workDir?: string): { markdown: string; runs: CountedRun[] } {
  const runs: CountedRun[] = [];
  const missing: string[] = [];
  for (const id of runIds) {
    const inputs = readRun(id, gh, workDir);
    if (inputs) runs.push(countedRun(inputs));
    else missing.push(id);
  }
  const notes = runs.filter((r) => r.note).map((r) => `- ${r.runId}: ${r.counted ? '' : 'not counted, '}${r.note ?? ''}`);
  const markdown = [
    `Runs: ${runIds.join(', ')} (${runs.filter((r) => r.counted).length} counted).`,
    ...(missing.length > 0 ? [`Unreadable (not counted): ${missing.join(', ')}.`] : []),
    ...(notes.length > 0 ? ['', ...notes] : []),
    '',
    '### SC-005 (Android caches)',
    '',
    sc005Table(runs),
    '',
    '### SC-007 (iOS job)',
    '',
    sc007Table(runs),
    '',
    '### US4 (iOS flow attempts)',
    '',
    us4Table(runs),
    '',
  ].join('\n');
  return { markdown, runs };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { runs: { type: 'string' }, out: { type: 'string' } }, strict: true });
  const ids = (values.runs ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) {
    console.error('Usage: node scripts/ci/run-metrics.ts --runs <id>[,<id>…] [--out <file>]');
    process.exitCode = 2;
  } else {
    const { markdown } = metricsMarkdown(ids);
    if (values.out) writeFileSync(values.out, markdown);
    console.log(markdown);
  }
}
