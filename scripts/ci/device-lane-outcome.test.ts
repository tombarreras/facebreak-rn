import { validateVerifyRun } from '@facebreak/core';

import { decideLane, EMULATOR_NOT_STARTED } from './device-lane-outcome.ts';

describe('decideLane (009 FR-005)', () => {
  it('passes when the emulator step passed', () => {
    expect(decideLane('success', 'skipped', true)).toMatchObject({ exitCode: 0 });
  });

  it('passes when the fallback emulator step passed', () => {
    expect(decideLane('failure', 'success', true)).toMatchObject({ exitCode: 0 });
  });

  it('fails when verify ran and failed (a summary exists)', () => {
    expect(decideLane('failure', 'skipped', true)).toMatchObject({ exitCode: 1 });
    expect(decideLane('failure', 'failure', true)).toMatchObject({ exitCode: 1 });
  });

  it('reports not-run with a warning, never pass, when no emulator started (no summary)', () => {
    const decision = decideLane('failure', 'failure', false, () => '2026-11-30T00:00:00Z');
    expect(decision.exitCode).toBe(0);
    expect(decision.message).toBe(`::warning title=android-16kb::e2e-android-16kb not run: ${EMULATOR_NOT_STARTED}`);
    expect(decision.notRun?.checks).toEqual([{ id: 'e2e-android-16kb', status: 'not-run', reason: EMULATOR_NOT_STARTED, durationMs: 0, attempts: 1, details: [] }]);
    expect(decision.notRun?.checks.some((c) => c.status === 'pass')).toBe(false);
    expect(decision.notRun && validateVerifyRun(decision.notRun)).toEqual([]);
  });

  it('fails a cancelled lane', () => {
    expect(decideLane('cancelled', 'skipped', false)).toMatchObject({ exitCode: 1 });
  });
});
