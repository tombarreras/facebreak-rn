// Tells the gate whether a failed iOS job failed on the tests or on the hosted macOS runner (001 FR-020,
// amended 2026-12-17; 010 A-48). `node scripts/ci/ios-failure-kind.ts` reads artifacts/verify/summary.json
// and writes `kind=none|infra|test` to $GITHUB_OUTPUT.
// infra: every failed check failed on a simulator command timing out (simctl hung on a slow runner), or
// on Maestro's iOS driver not starting (010 A-53).
// test: anything else, a missing summary included, so an unknown failure still blocks.
// A verify step that ran out of its own time limit without a summary counts as infra, as the job
// timeout it replaces did (010 A-50), unless a check or flow that had finished really failed: those are
// in artifacts/verify/progress.json and artifacts/e2e/ios/progress.json (010 A-53). IOS_VERIFY_STARTED (epoch seconds, written by the step) and
// IOS_VERIFY_LIMIT_MIN tell how long it ran.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type IosFailureKind = 'none' | 'infra' | 'test';

/** The step names IosSimulator gives its xcrun commands (scripts/verify/device/ios.ts). */
export const SIMULATOR_STEPS = ['simctl list', 'simulator boot', 'install', 'launch', 'warm-up launch', 'get_app_container', 'app languages'] as const;

const simulatorTimeout = new RegExp(`^(${SIMULATOR_STEPS.join('|')}): timed out after \\d+m$`);
/** DRIVER_NOT_STARTED of scripts/verify/e2e/maestro-runner.ts, after the flow's file name. */
const driverNotStarted = /^[\w-]+\.yaml: Maestro's iOS driver did not start in time$/;
const isInfra = (reason = '') => simulatorTimeout.test(reason) || driverNotStarted.test(reason);

interface RunLike {
  readonly checks?: readonly { readonly status?: string; readonly reason?: string }[];
}

/** Whether the verify step used (nearly) all of its time limit: it was stopped, not failed. */
export function ranOutOfTime(startedSec: number | undefined, limitMin: number | undefined, nowSec: number): boolean {
  if (startedSec === undefined || limitMin === undefined || !Number.isFinite(startedSec) || !Number.isFinite(limitMin)) return false;
  return nowSec - startedSec >= limitMin * 60 - 60;
}

/** What had finished when the verify step was stopped. */
export interface Progress {
  readonly checks?: RunLike['checks'];
  readonly flows?: readonly { readonly flow?: string; readonly status?: string; readonly reason?: string }[];
}

/** The failures among the finished checks and flows of a stopped run. */
export function finishedFailures(progress: Progress): { readonly reason: string }[] {
  const all = [progress.checks, progress.flows].flatMap((list) => (Array.isArray(list) ? (list as { status?: string; reason?: string }[]) : []));
  return all.filter((r) => r.status === 'fail').map((r) => ({ reason: r.reason ?? 'failed (no reason given)' }));
}

export function classifyIosRun(run: RunLike | undefined, timedOut = false, progress: Progress = {}): IosFailureKind {
  const checks = run?.checks;
  if (!Array.isArray(checks)) return timedOut && finishedFailures(progress).every((f) => isInfra(f.reason)) ? 'infra' : 'test';
  const failed = (checks as NonNullable<RunLike['checks']>).filter((c) => c.status === 'fail');
  if (failed.length === 0) return 'none';
  return failed.every((c) => isInfra(c.reason)) ? 'infra' : 'test';
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const read = <T>(...path: string[]): T | undefined => {
    const file = join(repoRoot, 'artifacts', ...path);
    try {
      return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined;
    } catch {
      return undefined;
    }
  };
  const run = read<RunLike>('verify', 'summary.json');
  const progress: Progress = {
    checks: read<Progress>('verify', 'progress.json')?.checks,
    flows: read<Progress>('e2e', 'ios', 'progress.json')?.flows,
  };
  const num = (value: string | undefined) => (value === undefined || value === '' ? undefined : Number(value));
  const timedOut = ranOutOfTime(num(process.env.IOS_VERIFY_STARTED), num(process.env.IOS_VERIFY_LIMIT_MIN), Date.now() / 1000);
  if (timedOut && run === undefined) {
    console.log('The verify step ran out of its time limit before writing a summary.');
    for (const f of finishedFailures(progress)) console.log(`::${isInfra(f.reason) ? 'warning' : 'error'} title=iOS failed before the time limit::${f.reason.replace(/\r?\n/g, ' ')}`);
  }
  const kind = classifyIosRun(run, timedOut, progress);
  console.log(`iOS failure kind: ${kind}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `kind=${kind}\n`);
}
