// The result of the android-16kb job (009 FR-005, contracts/ci-amendments.md). The verify steps run
// with continue-on-error, and this step decides:
// - a verify step succeeded: pass;
// - a verify step failed and wrote artifacts/verify/summary.json: the checks failed, so the job fails;
// - no summary, but an emulator started (the verify steps write EMULATOR_STARTED_SENTINEL once
//   `getconf PAGE_SIZE` answers): verify crashed or timed out, so the job fails;
// - no summary and no emulator ever started: the lane is `not-run` (never `pass`): write a summary
//   saying so, annotate a warning, and let the job succeed.
// `node scripts/ci/device-lane-outcome.ts` with PRIMARY and FALLBACK set to the steps' outcomes.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { VerifyRun } from '@facebreak/core';

export type StepOutcome = 'success' | 'failure' | 'cancelled' | 'skipped';

/** Written by the verify steps in ci.yml once the 16 KB-page emulator answers adb (repo-relative). */
export const EMULATOR_STARTED_SENTINEL = 'artifacts/ci/android-16kb-emulator-started';

export const EMULATOR_NOT_STARTED = 'the 16 KB-page emulator (API 35 google_apis_ps16k x86_64) could not be started on this runner';

export interface LaneDecision {
  readonly exitCode: 0 | 1;
  /** A not-run summary to write when the emulator never started. */
  readonly notRun?: VerifyRun;
  readonly message: string;
}

export function decideLane(
  primary: StepOutcome,
  fallback: StepOutcome,
  summaryExists: boolean,
  emulatorStarted: boolean,
  now: () => string = () => new Date().toISOString(),
): LaneDecision {
  const final = fallback === 'skipped' ? primary : fallback;
  if (final === 'success') return { exitCode: 0, message: 'android-16kb: verify passed' };
  if (summaryExists) return { exitCode: 1, message: `android-16kb: verify ${final} (see artifacts/verify/summary.json)` };
  if (final === 'cancelled') return { exitCode: 1, message: 'android-16kb: cancelled' };
  if (emulatorStarted) {
    return { exitCode: 1, message: `android-16kb: the 16 KB-page emulator started but verify ${final} without writing artifacts/verify/summary.json (crashed or timed out)` };
  }
  const at = now();
  return {
    exitCode: 0,
    message: `::warning title=android-16kb::e2e-android-16kb not run: ${EMULATOR_NOT_STARTED}`,
    notRun: {
      mode: 'full',
      gate: false,
      job: 'android-16kb',
      platform: 'android',
      host: { os: 'linux', iosAvailable: false, androidAvailable: true },
      startedAt: at,
      finishedAt: at,
      checks: [{ id: 'e2e-android-16kb', status: 'not-run', reason: EMULATOR_NOT_STARTED, durationMs: 0, attempts: 1, details: [] }],
      exitCode: 0,
    },
  };
}

function outcome(value: string | undefined): StepOutcome {
  return value === 'success' || value === 'failure' || value === 'cancelled' || value === 'skipped' ? value : 'skipped';
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const summary = join(repoRoot, 'artifacts', 'verify', 'summary.json');
  const decision = decideLane(outcome(process.env.PRIMARY), outcome(process.env.FALLBACK), existsSync(summary), existsSync(join(repoRoot, EMULATOR_STARTED_SENTINEL)));
  if (decision.notRun) {
    mkdirSync(dirname(summary), { recursive: true });
    writeFileSync(summary, `${JSON.stringify(decision.notRun, null, 2)}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## android-16kb\n\nnot-run: ${EMULATOR_NOT_STARTED}\n`);
  }
  console.log(decision.message);
  process.exitCode = decision.exitCode;
}
