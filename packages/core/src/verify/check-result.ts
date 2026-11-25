// CheckResult and VerifyRun validation (data-model.md, CheckResult and VerifyRun).
import type { CheckId } from './check-ids.ts';
import { checkById, isCheckId } from './check-ids.ts';

export const CHECK_STATUSES = ['pass', 'fail', 'flaky', 'not-run'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export interface CheckResult {
  readonly id: CheckId;
  readonly status: CheckStatus;
  /** Required for `fail` and `not-run`: the first failing item, or why the check did not run. */
  readonly reason?: string;
  readonly durationMs: number;
  /** > 1 only for retried device checks. */
  readonly attempts: number;
  /** Paths to logs, reports and artifacts. */
  readonly details: readonly string[];
  /** Set when a prerequisite check failed. */
  readonly blockedBy?: CheckId;
}

export interface HostInfo {
  readonly os: string;
  readonly iosAvailable: boolean;
  readonly androidAvailable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Returns the list of rule violations; an empty list means the value is a valid CheckResult. */
export function validateCheckResult(value: unknown): string[] {
  if (!isRecord(value)) return ['check result must be an object'];
  const problems: string[] = [];
  const { id, status, reason, durationMs, attempts, details, blockedBy } = value;

  const idValid = isCheckId(id);
  if (!idValid) problems.push(`id must be a known check ID (got ${JSON.stringify(id)})`);
  if (typeof status !== 'string' || !(CHECK_STATUSES as readonly string[]).includes(status)) {
    problems.push(`status must be one of ${CHECK_STATUSES.join(', ')} (got ${JSON.stringify(status)})`);
  }
  if ((status === 'fail' || status === 'not-run') && (typeof reason !== 'string' || reason.trim() === '')) {
    problems.push(`reason is required when status is ${status}`);
  } else if (reason !== undefined && typeof reason !== 'string') {
    problems.push('reason must be a string');
  }
  if (!isNonNegativeInteger(durationMs)) problems.push('durationMs must be a non-negative integer');
  if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 1) {
    problems.push('attempts must be an integer >= 1');
  } else if (attempts > 1 && idValid && !checkById(id).device) {
    problems.push(`attempts > 1 is allowed only for device checks (${String(id)} is not one)`);
  }
  if (!Array.isArray(details) || !details.every((d) => typeof d === 'string')) {
    problems.push('details must be an array of strings');
  }
  if (blockedBy !== undefined && !isCheckId(blockedBy)) {
    problems.push(`blockedBy must name a known check (got ${JSON.stringify(blockedBy)})`);
  }
  return problems;
}

/** Validates a parsed `artifacts/verify/summary.json`. */
export function validateVerifyRun(value: unknown): string[] {
  if (!isRecord(value)) return ['verify run must be an object'];
  const problems: string[] = [];
  const { mode, host, startedAt, finishedAt, checks, exitCode } = value;
  if (mode !== 'fast' && mode !== 'full') problems.push(`mode must be fast or full (got ${JSON.stringify(mode)})`);
  if (
    !isRecord(host) ||
    typeof host.os !== 'string' ||
    typeof host.iosAvailable !== 'boolean' ||
    typeof host.androidAvailable !== 'boolean'
  ) {
    problems.push('host must be { os, iosAvailable, androidAvailable }');
  }
  for (const [name, stamp] of [
    ['startedAt', startedAt],
    ['finishedAt', finishedAt],
  ] as const) {
    if (typeof stamp !== 'string' || Number.isNaN(Date.parse(stamp))) problems.push(`${name} must be an ISO timestamp`);
  }
  if (!Array.isArray(checks)) {
    problems.push('checks must be an array');
    return problems;
  }
  checks.forEach((check: unknown, index) => {
    for (const problem of validateCheckResult(check)) problems.push(`checks[${index}]: ${problem}`);
  });
  const anyFailed = checks.some((c: unknown) => isRecord(c) && c.status === 'fail');
  if (exitCode !== (anyFailed ? 1 : 0)) {
    problems.push(`exitCode must be ${anyFailed ? 1 : 0} (any check failed: ${String(anyFailed)})`);
  }
  return problems;
}

