import type { VerifyRun } from '@facebreak/core';

import { annotations, summaryMarkdown } from './step-summary.ts';

const run: VerifyRun = {
  mode: 'fast',
  gate: false,
  host: { os: 'linux', iosAvailable: false, androidAvailable: false },
  startedAt: '2026-11-25T00:00:00Z',
  finishedAt: '2026-11-25T00:01:00Z',
  exitCode: 1,
  checks: [
    { id: 'typecheck', status: 'pass', durationMs: 14_000, attempts: 1, details: ['artifacts/verify/typecheck.log'] },
    { id: 'unit', status: 'fail', reason: 'core > sums | adds: expected 2', durationMs: 21_000, attempts: 1, details: ['artifacts/verify/junit/jest.xml'] },
    { id: 'e2e-android', status: 'flaky', reason: 'smoke.yaml passed on retry 2/2', durationMs: 100_000, attempts: 2, details: ['artifacts/e2e/android/smoke'] },
    { id: 'build-ios', status: 'not-run', reason: 'iOS unavailable on this host', durationMs: 0, attempts: 1, details: [] },
  ],
};

describe('step summary', () => {
  it('turns summary.json into a Markdown table', () => {
    const md = summaryMarkdown(run, 'static');
    expect(md).toContain('## static (fast) - linux');
    expect(md).toContain('| Check | Status | Time | Details |');
    expect(md).toContain('| typecheck | pass | 14s | `artifacts/verify/typecheck.log` |');
    expect(md).toContain('| unit | **FAIL** | 21s | core > sums \\| adds: expected 2 `artifacts/verify/junit/jest.xml` |');
    expect(md).toContain('| build-ios | not-run |  | iOS unavailable on this host |');
  });

  it('writes one ::error per failed check and one ::warning per flaky check, with the reason and details path', () => {
    expect(annotations(run)).toEqual([
      '::error title=verify unit::core > sums | adds: expected 2 (details: artifacts/verify/junit/jest.xml)',
      '::warning title=verify e2e-android::smoke.yaml passed on retry 2/2 (details: artifacts/e2e/android/smoke)',
    ]);
  });

  it('escapes newlines and percent signs in annotations', () => {
    const [line] = annotations({ ...run, checks: [{ id: 'lint', status: 'fail', reason: '100%\nbad', durationMs: 0, attempts: 1, details: [] }] });
    expect(line).toBe('::error title=verify lint::100%25%0Abad');
  });
});
