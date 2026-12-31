// The verify harness: plans the run, runs every registered check in contract order, resolves
// blocked checks, writes artifacts/verify/summary.json and prints the summary
// (contracts/verify-cli.md; research §10, A-29).
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type { CheckId, CheckResult, VerifyRun } from '@facebreak/core';
import { blockingPrerequisite, checkById, exitCodeFor, formatSummary, planRun, REASON_IOS_UNAVAILABLE, resolveBlocked, VerifyArgumentError } from '@facebreak/core';

import { parseVerifyArgs, UsageError, USAGE } from './cli.ts';
import type { HostDetails } from './host.ts';
import { detectHost } from './host.ts';
import { runCommand } from './run-command.ts';
import type { CheckContext, RunnerRegistry } from './types.ts';

export const REASON_NOT_IMPLEMENTED = 'not implemented';
export const REASON_IOS_REQUIRED_IN_CI = 'iOS unavailable on this CI runner (xcrun failed): the iOS job must run its iOS checks';

/**
 * The output a check leaves for checks in later CI jobs (009 contracts/verify-cli-amendments.md):
 * with `--job`, a dependency that belongs to another job is satisfied when its output exists, and
 * the dependent check is `not-run` otherwise. A dependency with no entry here (golden-preflight)
 * gates its own, earlier job, which the later job needs (research, Assumptions A-22).
 */
export const DEPENDENCY_OUTPUTS: Partial<Record<CheckId, (artifactsDir: string) => string>> = {
  'build-android': (artifactsDir) => join(artifactsDir, 'build', 'android', 'app-test.apk'),
  'build-ios': (artifactsDir) => join(artifactsDir, 'build', 'ios', 'DerivedData'),
};

/** The first dependency outside the job whose output is missing, as a not-run reason. */
export function missingJobDependency(id: CheckId, inPlan: ReadonlySet<CheckId>, artifactsDir: string, rel: (path: string) => string): string | undefined {
  for (const dep of checkById(id).dependsOn) {
    if (inPlan.has(dep)) continue;
    const output = DEPENDENCY_OUTPUTS[dep];
    if (output && !existsSync(output(artifactsDir))) {
      return `${dep} (CI job ${checkById(dep).ciJob}) output ${rel(output(artifactsDir))} not found`;
    }
  }
  return undefined;
}

export interface HarnessOptions {
  readonly argv: readonly string[];
  readonly repoRoot: string;
  /** Absolute path of the artifacts directory (default <repoRoot>/artifacts). */
  readonly artifactsDir?: string;
  readonly runners: RunnerRegistry;
  readonly detectHost?: () => HostDetails;
  readonly env?: NodeJS.ProcessEnv;
  readonly write?: (text: string) => void;
  readonly writeError?: (text: string) => void;
}

function toPosix(path: string): string {
  return path.split(sep).join('/');
}

/** Runs the verify command and returns its exit code (0, 1 or 2). */
export async function runVerify(options: HarnessOptions): Promise<number> {
  const write = options.write ?? ((text: string) => process.stdout.write(text));
  const writeError = options.writeError ?? ((text: string) => process.stderr.write(text));
  try {
    return await runVerifyUnsafe(options, write);
  } catch (error) {
    if (error instanceof UsageError || error instanceof VerifyArgumentError) {
      writeError(`verify: ${error.message}\n\n${USAGE}\n`);
      return 2;
    }
    writeError(`verify: the harness crashed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    return 2;
  }
}

async function runVerifyUnsafe(options: HarnessOptions, write: (text: string) => void): Promise<number> {
  const args = parseVerifyArgs(options.argv);
  if (args.help) {
    write(`${USAGE}\n`);
    return 0;
  }
  const env = options.env ?? process.env;
  const host = (options.detectHost ?? detectHost)();
  const plan = planRun({
    mode: args.mode,
    host,
    ...(args.only ? { only: args.only } : {}),
    ...(args.job ? { job: args.job } : {}),
    ...(args.platform ? { platform: args.platform } : {}),
  });

  const repoRoot = options.repoRoot;
  const artifactsDir = options.artifactsDir ?? join(repoRoot, 'artifacts');
  const verifyDir = join(artifactsDir, 'verify');
  rmSync(verifyDir, { recursive: true, force: true });
  mkdirSync(verifyDir, { recursive: true });
  const rel = (path: string) => toPosix(relative(repoRoot, path));

  const requireIos = Boolean(env.CI) && plan.platform === 'ios';
  const inPlan = new Set(plan.steps.map((s) => s.id));
  const startedAt = new Date().toISOString();
  const results: CheckResult[] = [];
  for (const step of plan.steps) {
    if (step.action === 'skip') {
      // The CI iOS job asks for --platform ios: there, an iOS-less runner is a failure, never a
      // green job with no iOS check run (FR-019).
      if (requireIos && step.reason === REASON_IOS_UNAVAILABLE) {
        results.push({ id: step.id, status: 'fail', reason: REASON_IOS_REQUIRED_IN_CI, durationMs: 0, attempts: 1, details: [] });
        continue;
      }
      results.push({ id: step.id, status: 'not-run', reason: step.reason, durationMs: 0, attempts: 1, details: [] });
      continue;
    }
    const logPath = join(verifyDir, `${step.id}.log`);
    const logRelPath = rel(logPath);
    const log = (text: string) => {
      writeFileSync(logPath, text, { flag: 'a' });
    };
    log('');
    const blocker = blockingPrerequisite(step.id, results);
    if (blocker) {
      log(`[verify] not run: prerequisite ${blocker} failed\n`);
      results.push({
        id: step.id,
        status: 'fail',
        reason: `blocked by ${blocker}`,
        blockedBy: blocker,
        durationMs: 0,
        attempts: 1,
        details: [logRelPath],
      });
      continue;
    }
    const missing = plan.job ? missingJobDependency(step.id, inPlan, artifactsDir, rel) : undefined;
    if (missing) {
      log(`[verify] not run: ${missing}
`);
      results.push({ id: step.id, status: 'not-run', reason: missing, durationMs: 0, attempts: 1, details: [logRelPath] });
      continue;
    }
    const runner = options.runners[step.id];
    if (!runner) {
      log(`[verify] ${step.id}: ${REASON_NOT_IMPLEMENTED} (research A-29)\n`);
      results.push({
        id: step.id,
        status: 'fail',
        reason: REASON_NOT_IMPLEMENTED,
        durationMs: 0,
        attempts: 1,
        details: [logRelPath],
      });
      continue;
    }
    write(`verify: running ${step.id}...\n`);
    const context: CheckContext = {
      id: step.id,
      repoRoot,
      artifactsDir,
      logPath,
      logRelPath,
      host,
      mode: plan.mode,
      env,
      ci: Boolean(env.CI),
      ...(plan.job ? { job: plan.job } : {}),
      log,
      rel,
      run: (command, commandArgs, runOptions) =>
        runCommand(command, commandArgs, { cwd: repoRoot, env, ...runOptions, logPath }),
    };
    const started = Date.now();
    let result: CheckResult;
    try {
      const outcome = await runner(context);
      const details = [...(outcome.details ?? [])];
      if (!details.includes(logRelPath)) details.push(logRelPath);
      result = {
        id: step.id,
        status: outcome.status,
        ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}),
        durationMs: Date.now() - started,
        attempts: outcome.attempts ?? 1,
        details,
      };
      if ((result.status === 'fail' || result.status === 'not-run') && !result.reason) {
        result = { ...result, reason: result.status === 'fail' ? 'failed (no reason given)' : 'not run (no reason given)' };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`\n[verify] runner crashed: ${error instanceof Error ? (error.stack ?? message) : message}\n`);
      result = {
        id: step.id,
        status: 'fail',
        reason: `runner crashed: ${message}`,
        durationMs: Date.now() - started,
        attempts: 1,
        details: [logRelPath],
      };
    }
    results.push(result);
    // A job stopped by its time limit never writes summary.json; this keeps what had finished (010 A-53).
    writeFileSync(join(verifyDir, 'progress.json'), `${JSON.stringify({ checks: results }, null, 2)}\n`);
  }

  const checks = resolveBlocked(results);
  const run: VerifyRun = {
    mode: plan.mode,
    gate: plan.gate,
    ...(plan.only ? { only: plan.only } : {}),
    ...(plan.job ? { job: plan.job } : {}),
    ...(plan.platform ? { platform: plan.platform } : {}),
    host: { os: host.os, iosAvailable: host.iosAvailable, androidAvailable: host.androidAvailable },
    startedAt,
    finishedAt: new Date().toISOString(),
    checks,
    exitCode: exitCodeFor(checks),
  };
  writeFileSync(join(verifyDir, 'summary.json'), `${JSON.stringify(run, null, 2)}\n`);
  write(`\n${formatSummary(run)}`);
  return run.exitCode;
}
