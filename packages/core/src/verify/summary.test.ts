import { describe, expect, it } from '@jest/globals';

import type { CheckResult } from './check-result.ts';
import type { VerifyRun } from './run-plan.ts';
import { formatDuration, formatSummary } from './summary.ts';

function r(partial: Partial<CheckResult> & Pick<CheckResult, 'id' | 'status'>): CheckResult {
  return { durationMs: 0, attempts: 1, details: [], ...partial };
}

const checks: CheckResult[] = [
  r({ id: 'typecheck', status: 'pass', durationMs: 14_000 }),
  r({ id: 'lint', status: 'pass', durationMs: 9_000 }),
  r({
    id: 'core-boundary',
    status: 'fail',
    durationMs: 2_000,
    reason: 'packages/core/src/frames/frame.ts imports "react-native"',
    details: ['artifacts/verify/core-boundary.log'],
  }),
  r({ id: 'unit', status: 'pass', durationMs: 21_000 }),
  r({ id: 'release-guard', status: 'pass', durationMs: 48_000 }),
  r({ id: 'secrets', status: 'not-run', reason: 'gitleaks not installed' }),
  r({ id: 'golden-preflight', status: 'pass', durationMs: 1_000 }),
  r({ id: 'build-android', status: 'pass', durationMs: 252_000 }),
  r({
    id: 'golden-android',
    status: 'fail',
    durationMs: 123_000,
    reason: 'CharacterFlawsModel3 character-flaws/model-03: score Vain 0.4140 vs 0.4609 (diff 0.0469 > 0.02)',
    details: ['artifacts/golden/android/report.md', 'artifacts/verify/golden-android.log'],
  }),
  r({
    id: 'e2e-android',
    status: 'flaky',
    durationMs: 100_000,
    attempts: 2,
    reason: 'smoke.yaml passed on retry 2/2',
    details: ['artifacts/e2e/android/smoke/'],
  }),
  r({ id: 'build-ios', status: 'not-run', reason: 'iOS unavailable on this host' }),
  r({ id: 'golden-ios', status: 'not-run', reason: 'iOS unavailable on this host' }),
  r({ id: 'e2e-ios', status: 'not-run', reason: 'iOS unavailable on this host' }),
];

const fullRun: VerifyRun = {
  mode: 'full',
  gate: true,
  host: { os: 'windows', iosAvailable: false, androidAvailable: true },
  startedAt: '2026-11-24T10:00:00.000Z',
  finishedAt: '2026-11-24T10:10:00.000Z',
  checks,
  exitCode: 1,
};

describe('formatSummary', () => {
  it('prints the contract layout', () => {
    expect(formatSummary(fullRun)).toMatchSnapshot();
  });

  it('starts with the header line and ends with the RESULT line for a gate run', () => {
    const lines = formatSummary(fullRun).trimEnd().split('\n');
    expect(lines[0]).toBe('FaceBreak verify (full) - windows, iOS unavailable on this host');
    expect(lines.at(-1)).toBe('RESULT: FAIL (2 failed, 1 flaky, 4 not run)');
    expect(formatSummary(fullRun)).not.toContain('NOT A COMPLETION GATE');
  });

  it('puts the details path of a failure on its own -> line, aligned with DETAILS', () => {
    const lines = formatSummary(fullRun).split('\n');
    const header = lines.find((l) => l.includes('DETAILS')) ?? '';
    const column = header.indexOf('DETAILS');
    const arrow = lines.find((l) => l.includes('-> artifacts/verify/core-boundary.log')) ?? '';
    expect(arrow.indexOf('->')).toBe(column);
    const row = lines.find((l) => l.startsWith('  core-boundary')) ?? '';
    expect(row.indexOf('packages/core')).toBe(column);
    expect(row).toContain('FAIL');
  });

  it('prints NOT A COMPLETION GATE for fast mode', () => {
    const text = formatSummary({ ...fullRun, mode: 'fast', gate: false });
    expect(text.trimEnd().split('\n').at(-1)).toBe('NOT A COMPLETION GATE');
    expect(text).toContain('FaceBreak verify (fast)');
  });

  it('prints NOT A COMPLETION GATE for --only', () => {
    const text = formatSummary({ ...fullRun, gate: false, only: ['unit'] });
    expect(text).toContain('NOT A COMPLETION GATE');
    expect(text).toContain('--only unit');
  });

  it('prints RESULT: PASS when nothing failed and omits the iOS note on macOS', () => {
    const text = formatSummary({
      ...fullRun,
      host: { os: 'macos', iosAvailable: true, androidAvailable: true },
      checks: [r({ id: 'unit', status: 'pass', durationMs: 5 })],
      exitCode: 0,
    });
    expect(text.split('\n')[0]).toBe('FaceBreak verify (full) - macos');
    expect(text).toContain('RESULT: PASS (0 failed, 0 flaky, 0 not run)');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [999, '1s'],
    [14_000, '14s'],
    [59_400, '59s'],
    [60_000, '1m00s'],
    [123_000, '2m03s'],
    [252_000, '4m12s'],
  ])('%d ms is %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('formatSummary with long check IDs (004)', () => {
  it('widens the CHECK column so the longest ID keeps a gap before STATUS', () => {
    const run = { ...fullRun, checks: [...fullRun.checks, r({ id: 'golden-still-android', status: 'not-run', reason: 'fast mode' })] };
    const lines = formatSummary(run).split('\n');
    const header = lines.find((l) => l.includes('DETAILS')) ?? '';
    const row = lines.find((l) => l.startsWith('  golden-still-android')) ?? '';
    expect(row.indexOf('not-run')).toBe(header.indexOf('STATUS'));
    expect(row.slice(0, row.indexOf('not-run'))).toMatch(/golden-still-android {2}$/);
  });
});
