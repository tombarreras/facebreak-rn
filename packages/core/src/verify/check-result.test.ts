import { describe, expect, it } from '@jest/globals';

import { validateCheckResult, validateVerifyRun } from './check-result.ts';

const base = { id: 'unit', status: 'pass', durationMs: 10, attempts: 1, details: [] };

describe('validateCheckResult', () => {
  it('accepts a passing result', () => {
    expect(validateCheckResult(base)).toEqual([]);
  });

  it('rejects an unknown check ID', () => {
    expect(validateCheckResult({ ...base, id: 'nope' })).toEqual([expect.stringContaining('id')]);
  });

  it('rejects an unknown status', () => {
    expect(validateCheckResult({ ...base, status: 'ok' })).toEqual([expect.stringContaining('status')]);
  });

  it.each(['not-run', 'fail'])('rejects %s without a reason', (status) => {
    expect(validateCheckResult({ ...base, status })).toEqual([expect.stringContaining('reason')]);
    expect(validateCheckResult({ ...base, status, reason: '' })).toEqual([expect.stringContaining('reason')]);
    expect(validateCheckResult({ ...base, status, reason: 'fast mode' })).toEqual([]);
  });

  it('allows attempts > 1 only for device checks', () => {
    expect(validateCheckResult({ ...base, id: 'e2e-android', status: 'flaky', attempts: 2 })).toEqual([]);
    expect(validateCheckResult({ ...base, attempts: 2 })).toEqual([expect.stringContaining('attempts')]);
    expect(validateCheckResult({ ...base, attempts: 0 })).toEqual([expect.stringContaining('attempts')]);
  });

  it('requires a non-negative integer durationMs and string details', () => {
    expect(validateCheckResult({ ...base, durationMs: -1 })).toEqual([expect.stringContaining('durationMs')]);
    expect(validateCheckResult({ ...base, durationMs: 1.5 })).toEqual([expect.stringContaining('durationMs')]);
    expect(validateCheckResult({ ...base, details: [3] })).toEqual([expect.stringContaining('details')]);
  });

  it('requires blockedBy to name a known check', () => {
    const blocked = { ...base, id: 'e2e-android', status: 'fail', reason: 'blocked by build-android' };
    expect(validateCheckResult({ ...blocked, blockedBy: 'build-android' })).toEqual([]);
    expect(validateCheckResult({ ...blocked, blockedBy: 'compile' })).toEqual([expect.stringContaining('blockedBy')]);
  });

  it('rejects a value that is not an object', () => {
    expect(validateCheckResult(null)).toEqual(['check result must be an object']);
  });
});

describe('validateVerifyRun', () => {
  const run = {
    mode: 'fast',
    host: { os: 'windows', iosAvailable: false, androidAvailable: true },
    startedAt: '2026-11-24T10:00:00.000Z',
    finishedAt: '2026-11-24T10:01:00.000Z',
    checks: [base],
    exitCode: 0,
  };

  it('accepts a valid run', () => {
    expect(validateVerifyRun(run)).toEqual([]);
  });

  it('requires exitCode to be 1 exactly when a check failed', () => {
    expect(validateVerifyRun({ ...run, exitCode: 1 })).toEqual([expect.stringContaining('exitCode')]);
    const failed = { ...run, checks: [{ ...base, status: 'fail', reason: 'x' }], exitCode: 0 };
    expect(validateVerifyRun(failed)).toEqual([expect.stringContaining('exitCode')]);
  });

  it('reports problems inside checks with their index', () => {
    expect(validateVerifyRun({ ...run, checks: [{ ...base, status: 'fail' }], exitCode: 1 })).toEqual([
      expect.stringContaining('checks[0]'),
    ]);
  });

  it('rejects a bad mode and host', () => {
    expect(validateVerifyRun({ ...run, mode: 'quick' })).toEqual([expect.stringContaining('mode')]);
    expect(validateVerifyRun({ ...run, host: { os: 'windows' } })).toEqual([expect.stringContaining('host')]);
  });
});
