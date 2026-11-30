// Runs Maestro flows with the harness-enforced 3-minute limit (FR-016, A-20), one retry reported as
// flaky (A-17), and a screen recording and device log per attempt (FR-015).
import { basename, join } from 'node:path';

import type { CheckStatus } from '@facebreak/core';

import type { Recording } from '../device/recording.ts';
import type { CommandResult } from '../run-command.ts';

export const FLOW_TIMEOUT_MS = 3 * 60_000;
export const MAX_ATTEMPTS = 2;
export const MAESTRO_INSTALL_HELP =
  'Maestro not found: install Maestro 2.12.1 (https://docs.maestro.dev/getting-started/installing-maestro) and make sure `maestro` is on PATH, or set MAESTRO_BIN';

export interface FlowRunnerDeps {
  readonly maestro: string;
  readonly run: (command: string, args: readonly string[], options: { readonly timeoutMs: number; readonly env?: NodeJS.ProcessEnv }) => Promise<CommandResult>;
  readonly startRecording: (attemptDir: string) => Recording;
  readonly env?: NodeJS.ProcessEnv;
  /** Extra maestro arguments, e.g. ['--include-tags', '16kb'] (009 FR-004). */
  readonly extraArgs?: readonly string[];
}

export interface FlowOutcome {
  readonly flow: string;
  readonly status: Exclude<CheckStatus, 'not-run'>;
  readonly attempts: number;
  readonly reason?: string;
  /** artifacts/e2e/<platform>/<flow>/ */
  readonly dir: string;
}

/** The first failing step Maestro reports, or the last meaningful output line. */
export function failingStep(output: string): string {
  const lines = output.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  const marked = lines.find((l) => /❌|FAILED|Assertion is false|not found|Element not found|is not visible/i.test(l));
  return (marked ?? lines.at(-1) ?? 'flow failed').replace(/^❌\s*/, '');
}

export function flowName(flowPath: string): string {
  return basename(flowPath).replace(/\.ya?ml$/, '');
}

export async function runFlow(flowPath: string, platformDir: string, deps: FlowRunnerDeps): Promise<FlowOutcome> {
  const flow = flowName(flowPath);
  const dir = join(platformDir, flow);
  let lastReason = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const attemptDir = join(dir, `attempt-${attempt}`);
    const recording = deps.startRecording(attemptDir);
    let result: CommandResult;
    try {
      result = await deps.run(deps.maestro, ['test', flowPath, ...(deps.extraArgs ?? []), '--test-output-dir', attemptDir], {
        timeoutMs: FLOW_TIMEOUT_MS,
        ...(deps.env ? { env: deps.env } : {}),
      });
    } finally {
      await recording.stop();
    }
    if (result.exitCode === 0 && !result.timedOut) {
      return attempt === 1
        ? { flow, status: 'pass', attempts: 1, dir }
        : { flow, status: 'flaky', attempts: attempt, reason: `${flow}.yaml passed on retry ${attempt}/${MAX_ATTEMPTS}`, dir };
    }
    lastReason = result.timedOut ? 'timed out after 3m' : result.spawnError ? `maestro could not start: ${result.spawnError}` : failingStep(result.output);
  }
  return { flow, status: 'fail', attempts: MAX_ATTEMPTS, reason: `${flow}.yaml: ${lastReason}`, dir };
}

/** Combines the flow outcomes into one check result: any fail fails, else any flaky is flaky. */
export function combineFlows(outcomes: readonly FlowOutcome[]): { status: Exclude<CheckStatus, 'not-run'>; attempts: number; reason?: string; dir?: string } {
  const failed = outcomes.find((o) => o.status === 'fail');
  const attempts = Math.max(1, ...outcomes.map((o) => o.attempts));
  if (failed) return { status: 'fail', attempts, ...(failed.reason ? { reason: failed.reason } : {}), dir: failed.dir };
  const flaky = outcomes.find((o) => o.status === 'flaky');
  if (flaky) return { status: 'flaky', attempts, ...(flaky.reason ? { reason: flaky.reason } : {}), dir: flaky.dir };
  return { status: 'pass', attempts: 1 };
}
