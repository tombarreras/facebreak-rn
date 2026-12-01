import { validateVerifyRun } from '@facebreak/core';

import { decideLane, EMULATOR_NOT_STARTED, EMULATOR_STARTED_SENTINEL } from './device-lane-outcome.ts';

describe('decideLane (009 FR-005)', () => {
  it('passes when the emulator step passed', () => {
    expect(decideLane('success', 'skipped', true, true)).toMatchObject({ exitCode: 0 });
  });

  it('passes when the fallback emulator step passed', () => {
    expect(decideLane('failure', 'success', true, true)).toMatchObject({ exitCode: 0 });
  });

  it('fails when verify ran and failed (a summary exists)', () => {
    expect(decideLane('failure', 'skipped', true, true)).toMatchObject({ exitCode: 1 });
    expect(decideLane('failure', 'failure', true, true)).toMatchObject({ exitCode: 1 });
  });

  it('reports not-run with a warning, never pass, when no emulator started (no summary)', () => {
    const decision = decideLane('failure', 'failure', false, false, () => '2026-11-30T00:00:00Z');
    expect(decision.exitCode).toBe(0);
    expect(decision.message).toBe(`::warning title=android-16kb::e2e-android-16kb not run: ${EMULATOR_NOT_STARTED}`);
    expect(decision.notRun?.checks).toEqual([{ id: 'e2e-android-16kb', status: 'not-run', reason: EMULATOR_NOT_STARTED, durationMs: 0, attempts: 1, details: [] }]);
    expect(decision.notRun?.checks.some((c) => c.status === 'pass')).toBe(false);
    expect(decision.notRun && validateVerifyRun(decision.notRun)).toEqual([]);
  });

  it('fails a cancelled lane', () => {
    expect(decideLane('cancelled', 'skipped', false, false)).toMatchObject({ exitCode: 1 });
  });

  // Review finding: a verify run that started on the emulator and then crashed or timed out (no
  // summary) must fail the lane, never read as "the emulator never started".
  it.each([
    ['the action step (verify timed out or crashed, no fallback)', 'failure', 'skipped'],
    ['the fallback step (verify timed out or crashed)', 'failure', 'failure'],
  ] as const)('fails when an emulator started in %s but no summary was written', (_name, primary, fallback) => {
    const decision = decideLane(primary, fallback, false, true);
    expect(decision.exitCode).toBe(1);
    expect(decision.notRun).toBeUndefined();
    expect(decision.message).toContain('crashed or timed out');
  });

  it('names the sentinel the workflow writes', () => {
    expect(EMULATOR_STARTED_SENTINEL).toBe('artifacts/ci/android-16kb-emulator-started');
  });
});
