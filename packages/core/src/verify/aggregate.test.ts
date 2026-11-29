import { describe, expect, it } from '@jest/globals';

import { blockingPrerequisite, exitCodeFor, resolveBlocked } from './aggregate.ts';
import type { CheckResult } from './check-result.ts';

function result(id: CheckResult['id'], status: CheckResult['status'], reason?: string): CheckResult {
  return { id, status, durationMs: 1, attempts: 1, details: [], ...(reason ? { reason } : {}) };
}

describe('resolveBlocked', () => {
  it('fails a check whose prerequisite failed, with blockedBy set', () => {
    const out = resolveBlocked([
      result('build-android', 'fail', 'gradle failed'),
      result('golden-preflight', 'pass'),
      result('golden-android', 'pass'),
      result('e2e-android', 'pass'),
    ]);
    const golden = out.find((r) => r.id === 'golden-android');
    expect(golden).toMatchObject({ status: 'fail', blockedBy: 'build-android', reason: 'blocked by build-android' });
    expect(out.find((r) => r.id === 'e2e-android')).toMatchObject({ status: 'fail', blockedBy: 'build-android' });
  });

  it('keeps the own result of independent checks (US1 AC3)', () => {
    const out = resolveBlocked([
      result('typecheck', 'fail', 'TS2322'),
      result('lint', 'pass'),
      result('unit', 'pass'),
    ]);
    expect(out.map((r) => r.status)).toEqual(['fail', 'pass', 'pass']);
    expect(out[1]?.blockedBy).toBeUndefined();
  });

  it('does not block on a prerequisite that passed, was not run or is absent', () => {
    const out = resolveBlocked([
      result('golden-preflight', 'not-run', 'fast mode'),
      result('build-android', 'pass'),
      result('golden-android', 'pass'),
      result('e2e-ios', 'pass'),
    ]);
    expect(out.every((r) => r.blockedBy === undefined)).toBe(true);
  });

  it('names the first failed prerequisite in contract order', () => {
    const out = resolveBlocked([
      result('golden-preflight', 'fail', 'model missing'),
      result('build-android', 'fail', 'gradle'),
      result('golden-android', 'pass'),
    ]);
    expect(out[2]?.blockedBy).toBe('golden-preflight');
  });

  it('keeps a planned not-run check as not-run even when its prerequisite failed', () => {
    const out = resolveBlocked([result('golden-preflight', 'fail', 'models missing'), result('golden-android', 'not-run', 'fast mode')]);
    expect(out[1]).toMatchObject({ status: 'not-run', reason: 'fast mode' });
    expect(out[1]?.blockedBy).toBeUndefined();
  });

  it('does not change the input', () => {
    const input = [result('build-android', 'fail', 'x'), result('e2e-android', 'pass')];
    resolveBlocked(input);
    expect(input[1]?.status).toBe('pass');
  });
});

describe('blockingPrerequisite', () => {
  it('returns the failed prerequisite or undefined', () => {
    const done = [result('build-ios', 'fail', 'xcodebuild')];
    expect(blockingPrerequisite('e2e-ios', done)).toBe('build-ios');
    expect(blockingPrerequisite('e2e-android', done)).toBeUndefined();
  });
});

describe('exitCodeFor', () => {
  it('is 1 if and only if a check failed', () => {
    expect(exitCodeFor([result('unit', 'pass')])).toBe(0);
    expect(exitCodeFor([result('unit', 'pass'), result('lint', 'fail', 'x')])).toBe(1);
  });

  it('never fails for flaky or not-run checks', () => {
    expect(exitCodeFor([result('e2e-android', 'flaky'), result('secrets', 'not-run', 'gitleaks not installed')])).toBe(0);
  });

  it('is 0 for an empty run', () => {
    expect(exitCodeFor([])).toBe(0);
  });
});
