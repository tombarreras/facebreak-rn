// Runs Maestro flows with the harness-enforced limit (FR-016, A-20: 3 minutes, 6 on iOS), one retry
// reported as flaky (A-17), and a screen recording and device log per attempt (FR-015).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { CheckStatus, FlowAttemptTiming } from '@facebreak/core';
import { flowPhases } from '@facebreak/core';

import type { Recording } from '../device/recording.ts';
import type { CommandResult } from '../run-command.ts';

export const FLOW_TIMEOUT_MS = 3 * 60_000;
/**
 * iOS ceiling (001 FR-016 amended 2026-12-01). On slow macOS runners, each iOS flow spends 2 to 3
 * minutes on install-like overhead before and around its steps: XCTest driver start-up, the
 * clearState reinstall and a cold start. The flows' own waits still fail a stuck app quickly.
 */
export const IOS_FLOW_TIMEOUT_MS = 6 * 60_000;
export const MAX_ATTEMPTS = 2;
/**
 * Maestro lost its connection to the device or its on-device driver: the flow's own steps did not
 * fail. In run 50467453389 the first flow's two attempts both died this way within 250 ms of
 * starting, while adb itself worked and every later flow passed (005 research A-37).
 */
export const DEVICE_LOST = /device offline|DeviceServerDiedException|Device server died/i;

/** Whether an attempt failed because Maestro lost the device, from its output or commands.json. */
export function lostDevice(output: string, commands: unknown): boolean {
  if (DEVICE_LOST.test(output)) return true;
  try {
    return commands !== undefined && DEVICE_LOST.test(JSON.stringify(commands));
  } catch {
    return false;
  }
}

export function flowTimeoutMs(platform: 'android' | 'ios'): number {
  return platform === 'ios' ? IOS_FLOW_TIMEOUT_MS : FLOW_TIMEOUT_MS;
}
export const MAESTRO_INSTALL_HELP =
  'Maestro not found: install Maestro 2.12.1 (https://docs.maestro.dev/getting-started/installing-maestro) and make sure `maestro` is on PATH, or set MAESTRO_BIN';

export interface FlowRunnerDeps {
  readonly maestro: string;
  readonly run: (command: string, args: readonly string[], options: { readonly timeoutMs: number; readonly env?: NodeJS.ProcessEnv }) => Promise<CommandResult>;
  readonly startRecording: (attemptDir: string) => Recording;
  readonly env?: NodeJS.ProcessEnv;
  /** Extra maestro arguments, e.g. ['--include-tags', '16kb'] (009 FR-004). */
  readonly extraArgs?: readonly string[];
  /** Harness limit per attempt; defaults to FLOW_TIMEOUT_MS (3 minutes). */
  readonly timeoutMs?: number;
  /** Clock for the attempt timings (010 R-5); defaults to Date.now. */
  readonly now?: () => number;
  /** Maestro's command metadata of an attempt (`commands-*.json`), or undefined (A-12). */
  readonly readCommands?: (attemptDir: string) => unknown;
  /** Called once before each retry, never before the first attempt (010 A-38). */
  readonly beforeRetry?: () => Promise<void>;
  /** Called before every attempt, after {@link beforeRetry} (008 A-53: clear a system dialog). */
  readonly beforeAttempt?: () => Promise<void>;
  /** Number of the first attempt (default 1); a deferred retry continues the numbering (A-37). */
  readonly firstAttempt?: number;
  /** Attempts to run (default MAX_ATTEMPTS). */
  readonly attempts?: number;
}

export interface FlowOutcome {
  readonly flow: string;
  readonly status: Exclude<CheckStatus, 'not-run'>;
  readonly attempts: number;
  readonly reason?: string;
  /** artifacts/e2e/<platform>/<flow>/ */
  readonly dir: string;
  /** One entry per attempt (010 R-5, data-model.md "Flow attempt timing"). */
  readonly timings: readonly FlowAttemptTiming[];
  /** True when the flow failed and every attempt failed because Maestro lost the device (A-37). */
  readonly deviceLost?: boolean;
}

/** The first `commands-*.json` (Maestro 2.12: `commands.json`, 010 A-36) under the attempt folder, parsed; undefined when absent or unreadable (A-12). */
export function readMaestroCommands(attemptDir: string): unknown {
  const find = (dir: string, depth: number): string | undefined => {
    if (!existsSync(dir)) return undefined;
    const names = readdirSync(dir).sort();
    const own = names.find((n) => /^commands(-.*)?\.json$/.test(n));
    if (own) return join(dir, own);
    if (depth === 0) return undefined;
    for (const n of names) {
      const path = join(dir, n);
      if (statSync(path).isDirectory()) {
        const found = find(path, depth - 1);
        if (found) return found;
      }
    }
    return undefined;
  };
  try {
    const file = find(attemptDir, 2);
    return file ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/** Maestro never got its iOS driver running, so no step of the flow ran (010 A-53). */
export const DRIVER_NOT_STARTED = "Maestro's iOS driver did not start in time";

/** The first failing step Maestro reports, or the last meaningful output line. */
export function failingStep(output: string): string {
  if (/IOSDriverTimeoutException|iOS driver not ready in time/.test(output)) return DRIVER_NOT_STARTED;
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
  const now = deps.now ?? Date.now;
  const timings: FlowAttemptTiming[] = [];
  const first = deps.firstAttempt ?? 1;
  const last = first + (deps.attempts ?? MAX_ATTEMPTS) - 1;
  let allLost = true;
  for (let attempt = first; attempt <= last; attempt++) {
    const attemptDir = join(dir, `attempt-${attempt}`);
    if (attempt > first && deps.beforeRetry) await deps.beforeRetry();
    if (deps.beforeAttempt) await deps.beforeAttempt();
    const recording = deps.startRecording(attemptDir);
    let result: CommandResult;
    const startedMs = now();
    let endedMs = startedMs;
    try {
      result = await deps.run(deps.maestro, ['test', flowPath, ...(deps.extraArgs ?? []), '--test-output-dir', attemptDir], {
        timeoutMs: deps.timeoutMs ?? FLOW_TIMEOUT_MS,
        ...(deps.env ? { env: deps.env } : {}),
      });
      // The attempt ends when maestro exits (or the harness stops it), before the recording stops.
      endedMs = now();
    } finally {
      await recording.stop();
    }
    const durationMs = Math.max(0, Math.round(endedMs - startedMs));
    const passed = result.exitCode === 0 && !result.timedOut;
    const commands = (deps.readCommands ?? readMaestroCommands)(attemptDir);
    const phases = flowPhases(commands, durationMs, startedMs);
    timings.push({
      attempt,
      startedAt: new Date(startedMs).toISOString(),
      durationMs,
      status: passed ? 'pass' : result.timedOut ? 'timeout' : 'fail',
      ...(phases ? { phases } : {}),
    });
    if (passed) {
      return attempt === 1
        ? { flow, status: 'pass', attempts: 1, dir, timings }
        : { flow, status: 'flaky', attempts: attempt, reason: `${flow}.yaml passed on retry ${attempt}/${last}`, dir, timings };
    }
    if (result.timedOut || !lostDevice(result.output, commands)) allLost = false;
    lastReason = result.timedOut ? `timed out after ${Math.round((deps.timeoutMs ?? FLOW_TIMEOUT_MS) / 60_000)}m` : result.spawnError ? `maestro could not start: ${result.spawnError}` : failingStep(result.output);
  }
  return { flow, status: 'fail', attempts: last, reason: `${flow}.yaml: ${lastReason}`, dir, timings, ...(allLost ? { deviceLost: true } : {}) };
}

/** Combines the flow outcomes into one check result: any fail fails, else any flaky is flaky. */
export function combineFlows(outcomes: readonly FlowOutcome[]): { status: Exclude<CheckStatus, 'not-run'>; attempts: number; reason?: string; dir?: string } {
  // A flow that failed on its steps says more than one whose driver never started (010 A-53).
  const allFailed = outcomes.filter((o) => o.status === 'fail');
  const failed = allFailed.find((o) => !o.reason?.endsWith(DRIVER_NOT_STARTED)) ?? allFailed[0];
  const attempts = Math.max(1, ...outcomes.map((o) => o.attempts));
  if (failed) return { status: 'fail', attempts, ...(failed.reason ? { reason: failed.reason } : {}), dir: failed.dir };
  const flaky = outcomes.find((o) => o.status === 'flaky');
  if (flaky) return { status: 'flaky', attempts, ...(flaky.reason ? { reason: flaky.reason } : {}), dir: flaky.dir };
  return { status: 'pass', attempts: 1 };
}
