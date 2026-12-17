// CI run metrics for 009 SC-005, SC-007 and 010 US4 (010 research R-4, R-7; data-model.md "Counted
// run"; contracts/ci-validation.md "Run metrics"): parses `gh` job lists and job logs and renders the
// Markdown tables recorded in 009 research. Pure: no Node, React Native or Expo import.
import type { TimingsFile } from './flow-timings.ts';
import { allUnder, FLOW_TARGET_MS } from './flow-timings.ts';

export type CacheRestore = 'exact' | 'prefix' | 'miss' | 'unknown';

/** One job of `gh run view <id> --json jobs`. */
export interface GhJob {
  readonly databaseId: number;
  readonly name: string;
  readonly startedAt?: string | null;
  readonly completedAt?: string | null;
  readonly conclusion?: string | null;
  readonly steps?: readonly { readonly name: string; readonly conclusion?: string | null }[];
}

/** `gh run view <id> --json databaseId,createdAt,headSha,event,status,conclusion,jobs` */
export interface GhRun {
  readonly databaseId: number;
  readonly createdAt: string;
  readonly headSha: string;
  readonly event: string;
  readonly status?: string;
  readonly conclusion?: string | null;
  readonly jobs: readonly GhJob[];
}

export interface CountedRun {
  readonly runId: number;
  readonly date: string;
  readonly headSha: string;
  readonly event: string;
  readonly androidBuild?: {
    readonly gradle: CacheRestore;
    readonly ccache: CacheRestore;
    /** No save step ran (they are main-only, 009 FR-034). */
    readonly savesSkipped: boolean;
    readonly minutes: number;
  };
  readonly ios?: {
    readonly minutes: number;
    /** Percent, from the `iOS ccache:` summary line; undefined when the line is missing. */
    readonly hitRate?: number;
    readonly under30: boolean;
    /**
     * `finished` (success or failure inside the limit), `timeout` (cancelled after steps ran: the job
     * limit), `no-runner` (cancelled with no step: no macOS runner was assigned). SC-007, amended 2026-12-16.
     */
    readonly outcome: 'finished' | 'timeout' | 'no-runner';
  };
  readonly iosFlows?: {
    readonly longestS: number;
    readonly allUnder3: boolean;
    readonly timings: TimingsFile;
  };
  /** False for cancelled, recording or unreadable runs (A-9, A-13), with a note. */
  readonly counted: boolean;
  readonly note?: string;
}

/** Splits `gh run view --log` output (`<job>\t<step>\t<timestamp> <text>`) into text lines per step. */
export function logSteps(log: string): Map<string, string[]> {
  const steps = new Map<string, string[]>();
  for (const raw of log.split(/\r?\n/)) {
    const parts = raw.split('\t');
    if (parts.length < 3) continue;
    const step = parts[1] ?? '';
    const text = parts.slice(2).join('\t').replace(/^﻿?\d{4}-\d{2}-\d{2}T[\d:.]+Z ?/, '');
    const list = steps.get(step) ?? [];
    list.push(text);
    steps.set(step, list);
  }
  return steps;
}

/**
 * The result of an actions/cache restore step from its log lines: `exact` when the restored key is the
 * step's `key` input, `prefix` when a restore key matched, `miss` when nothing was found.
 */
export function cacheRestore(lines: readonly string[]): CacheRestore {
  if (lines.some((l) => /Cache not found for input keys/.test(l))) return 'miss';
  const restored = lines.map((l) => /Cache restored from key: (\S+)/.exec(l)?.[1]).find((k) => k !== undefined);
  const key = lines.map((l) => /^\s*key: (\S+)\s*$/.exec(l)?.[1]).find((k) => k !== undefined);
  if (restored !== undefined && key !== undefined) return restored === key ? 'exact' : 'prefix';
  if (lines.some((l) => /Cache hit for restore-key:/.test(l))) return 'prefix';
  if (lines.some((l) => /Cache hit for: /.test(l))) return 'exact';
  return 'unknown';
}

/** Hits, misses and rate of the `iOS ccache: …` step-summary line (009 FR-040). */
export function ccacheHitRate(log: string): { hits: number; misses: number; rate: number; restored: boolean } | undefined {
  const m = /iOS ccache: (\d+) hits, (\d+) misses \(([\d.]+)%\), cache (restored|missed)/.exec(log);
  if (!m) return undefined;
  return { hits: Number(m[1]), misses: Number(m[2]), rate: Number(m[3]), restored: m[4] === 'restored' };
}

/** Whole minutes and tenths between two ISO times, or undefined. */
export function jobMinutes(job: Pick<GhJob, 'startedAt' | 'completedAt'> | undefined): number | undefined {
  if (!job?.startedAt || !job.completedAt) return undefined;
  const ms = Date.parse(job.completedAt) - Date.parse(job.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 6000) / 10 : undefined;
}

const stepLines = (steps: Map<string, string[]>, pattern: RegExp) => [...steps.entries()].filter(([name]) => pattern.test(name)).flatMap(([, lines]) => lines);

/**
 * A restore step's lines; when `gh run view --log` labels every step `UNKNOWN STEP` (010 A-47), the lines
 * of the whole log that name the cache's key prefix instead.
 */
function restoreLines(steps: Map<string, string[]>, pattern: RegExp, keyPrefix: string): string[] {
  const own = stepLines(steps, pattern);
  return own.length > 0 ? own : [...steps.values()].flat().filter((l) => l.includes(keyPrefix));
}

export interface RunInputs {
  readonly run: GhRun;
  /** `gh run view <id> --log --job <android-build job>`; undefined when unreadable. */
  readonly androidBuildLog?: string;
  /** `gh run view <id> --log --job <ios job>`; undefined when unreadable. */
  readonly iosLog?: string;
  /** artifacts/e2e/ios/timings.json from verify-ios; undefined when absent. */
  readonly iosTimings?: TimingsFile;
}

/** One data-model "Counted run" from what `gh` returned; unreadable or incomplete runs do not count. */
export function countedRun(inputs: RunInputs): CountedRun {
  const { run } = inputs;
  const base = { runId: run.databaseId, date: run.createdAt.slice(0, 10), headSha: run.headSha, event: run.event };
  const androidJob = run.jobs.find((j) => j.name === 'android-build');
  const iosJob = run.jobs.find((j) => j.name === 'ios');
  const notes: string[] = [];
  // GitHub marks a run cancelled when a job hits its time limit, too; only a newer push also cancels the
  // gate (010 A-45), so a run whose gate finished is a full run.
  const gateJob = run.jobs.find((j) => j.name === 'gate');
  const cancelledByPush = run.conclusion === 'cancelled' && gateJob?.conclusion !== 'success' && gateJob?.conclusion !== 'failure';
  if (cancelledByPush) notes.push('cancelled by a newer push');

  let androidBuild: CountedRun['androidBuild'];
  const androidMinutes = jobMinutes(androidJob);
  if (inputs.androidBuildLog !== undefined && androidJob && androidMinutes !== undefined) {
    const steps = logSteps(inputs.androidBuildLog);
    const saves = (androidJob.steps ?? []).filter((s) => /^Save /.test(s.name));
    androidBuild = {
      gradle: cacheRestore(restoreLines(steps, /Restore Gradle cache/, 'gradle-Linux-')),
      ccache: cacheRestore(restoreLines(steps, /Restore ccache/, 'ccache-Linux-')),
      savesSkipped: saves.every((s) => s.conclusion === 'skipped'),
      minutes: androidMinutes,
    };
  } else notes.push('android-build unreadable');

  let ios: CountedRun['ios'];
  const iosMinutes = jobMinutes(iosJob);
  if (iosJob && iosMinutes !== undefined) {
    const rate = inputs.iosLog !== undefined ? ccacheHitRate(inputs.iosLog)?.rate : undefined;
    const outcome = iosJob.conclusion !== 'cancelled' ? 'finished' : (iosJob.steps ?? []).length > 0 ? 'timeout' : 'no-runner';
    ios = { minutes: iosMinutes, ...(rate !== undefined ? { hitRate: rate } : {}), under30: iosMinutes < 30, outcome };
  } else notes.push('ios unreadable');

  let iosFlows: CountedRun['iosFlows'];
  if (inputs.iosTimings) {
    const longest = Math.max(0, ...inputs.iosTimings.flows.flatMap((f) => f.attempts.map((a) => a.durationMs)));
    iosFlows = { longestS: Math.round(longest / 1000), allUnder3: allUnder(inputs.iosTimings, FLOW_TARGET_MS), timings: inputs.iosTimings };
  } else notes.push('iOS timings.json unreadable');

  const counted = !cancelledByPush && androidBuild !== undefined && ios !== undefined;
  return {
    ...base,
    ...(androidBuild ? { androidBuild } : {}),
    ...(ios ? { ios } : {}),
    ...(iosFlows ? { iosFlows } : {}),
    counted,
    ...(notes.length > 0 ? { note: notes.join('; ') } : {}),
  };
}

/** SC-005 for one run: Gradle and ccache restored (exact or from main by prefix) and no save step ran. */
export function sc005Met(run: CountedRun): boolean {
  const a = run.androidBuild;
  const hit = (r: CacheRestore) => r === 'exact' || r === 'prefix';
  return a !== undefined && hit(a.gradle) && hit(a.ccache) && a.savesSkipped;
}

/** The share of counted iOS jobs that must finish within the job limit (009 SC-007, amended 2026-12-16). */
export const SC007_SHARE = 0.8;

/**
 * 009 SC-007 (amended 2026-12-16): met when at least 80% of the counted iOS jobs that got a macOS runner
 * finished within the iOS job's 45-minute limit. A job that never got a runner is listed, not counted.
 */
export function sc007Verdict(runs: readonly CountedRun[]): { within: number; counted: number; noRunner: number; met: boolean; text: string } {
  const withIos = runs.filter((r) => r.counted && r.ios);
  const noRunner = withIos.filter((r) => r.ios?.outcome === 'no-runner').length;
  const counted = withIos.filter((r) => r.ios?.outcome !== 'no-runner');
  const within = counted.filter((r) => r.ios?.outcome === 'finished').length;
  const met = counted.length > 0 && within >= SC007_SHARE * counted.length;
  const queue = noRunner > 0 ? ` (${noRunner} without a macOS runner, not counted)` : '';
  return { within, counted: counted.length, noRunner, met, text: `${within} of ${counted.length} iOS jobs within the 45-minute limit${queue}: ${met ? 'met' : 'not met'}` };
}

const yesNo = (b: boolean) => (b ? 'yes' : 'no');
const unreadable = (r: CountedRun) => `| ${r.runId} | ${r.date} | unreadable | | | | |`;

export function sc005Table(runs: readonly CountedRun[]): string {
  const rows = runs.map((r) =>
    r.androidBuild
      ? `| ${r.runId} | ${r.date} | ${r.androidBuild.gradle} | ${r.androidBuild.ccache} | ${yesNo(r.androidBuild.savesSkipped)} | ${r.androidBuild.minutes} | ${yesNo(sc005Met(r))} |`
      : unreadable(r),
  );
  const counted = runs.filter((r) => r.counted && r.androidBuild);
  const met = counted.filter(sc005Met).length;
  return [
    '| Run | Date | Gradle restore | ccache restore | Saves skipped | android-build minutes | SC-005 |',
    '|-----|------|----------------|----------------|---------------|-----------------------|--------|',
    ...rows,
    '',
    `SC-005: ${met} of ${counted.length} counted runs restored both caches from main with no save step: ${counted.length > 0 && met === counted.length ? 'met' : 'not met'}`,
  ].join('\n');
}

export function sc007Table(runs: readonly CountedRun[]): string {
  const rows = runs.map((r) =>
    r.ios ? `| ${r.runId} | ${r.date} | ${r.ios.minutes} | ${r.ios.hitRate !== undefined ? `${r.ios.hitRate}%` : 'n/a'} | ${yesNo(r.ios.under30)} | ${r.ios.outcome} |` : `| ${r.runId} | ${r.date} | unreadable | | | |`,
  );
  return [
    '| Run | Date | iOS minutes | ccache hit rate | Under 30 | Outcome |',
    '|-----|------|-------------|-----------------|----------|---------|',
    ...rows,
    '',
    `SC-007: ${sc007Verdict(runs).text}`,
  ].join('\n');
}

export function us4Table(runs: readonly CountedRun[]): string {
  const rows: string[] = [];
  for (const r of runs) {
    if (!r.iosFlows) {
      rows.push(`| ${r.runId} | unreadable | | | |`);
      continue;
    }
    for (const f of r.iosFlows.timings.flows) {
      for (const a of f.attempts) {
        const p = a.phases;
        const phases = p ? `driver ${Math.round(p.driverMs / 1000)} s, launch ${Math.round(p.launchMs / 1000)} s, cold start ${Math.round(p.coldStartMs / 1000)} s, rest ${Math.round(p.restMs / 1000)} s` : 'n/a';
        rows.push(`| ${r.runId} | ${f.flow} | ${a.attempt} | ${Math.round(a.durationMs / 1000)} | ${phases} |`);
      }
    }
  }
  const read = runs.filter((r) => r.counted && r.iosFlows);
  const all = read.length > 0 && read.every((r) => r.iosFlows?.allUnder3);
  return [
    '| Run | Flow | Attempt | Seconds | Phases |',
    '|-----|------|---------|---------|--------|',
    ...rows,
    '',
    `US4 over ${read.length} counted runs: every attempt under 3 minutes: ${yesNo(all)}`,
  ].join('\n');
}
