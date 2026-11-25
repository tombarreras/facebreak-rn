// Blocked checks and the exit code (contracts/verify-cli.md, Statuses and Exit codes).
import type { CheckId } from './check-ids.ts';
import { checkById } from './check-ids.ts';
import type { CheckResult } from './check-result.ts';

/** The first prerequisite of `id` (in contract order) that has status `fail` in `done`. */
export function blockingPrerequisite(id: CheckId, done: readonly CheckResult[]): CheckId | undefined {
  return checkById(id).dependsOn.find((dep) => done.some((r) => r.id === dep && r.status === 'fail'));
}

/**
 * Turns every check whose prerequisite failed into `fail` with `blockedBy` set. Independent checks
 * keep their own result (US1 AC3). A prerequisite that passed, was not run or is not part of the
 * run does not block, and a check that was planned as not run (fast mode, no iOS) stays not run.
 */
export function resolveBlocked(results: readonly CheckResult[]): CheckResult[] {
  const out: CheckResult[] = [];
  for (const result of results) {
    const blocker = result.status === 'not-run' ? undefined : blockingPrerequisite(result.id, out);
    if (blocker) {
      out.push({ ...result, status: 'fail', reason: `blocked by ${blocker}`, blockedBy: blocker });
    } else {
      out.push(result);
    }
  }
  return out;
}

/** 1 if and only if a check has status `fail`; `flaky` and `not-run` never fail the run. */
export function exitCodeFor(results: readonly CheckResult[]): 0 | 1 {
  return results.some((r) => r.status === 'fail') ? 1 : 0;
}
