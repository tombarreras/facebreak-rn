import { decideGate, DOCS_ONLY, IOS_INFRA, IOS_PENDING, jobResult } from './gate.ts';

const ok = { changes: 'success', docsOnly: false, static: 'success', 'android-build': 'success', android: 'success', 'android-16kb': 'success', ios: 'success' } as const;

describe('decideGate', () => {
  it('is green when all four jobs succeeded on a ready pull request', () => {
    expect(decideGate({ ...ok, event: 'pull_request', draft: false })).toEqual({ ok: true, message: 'gate: PASS' });
  });

  it.each(['static', 'android-build', 'android', 'android-16kb'] as const)('needs %s to succeed', (job) => {
    for (const result of ['failure', 'cancelled', 'skipped'] as const) {
      const decision = decideGate({ ...ok, [job]: result, event: 'pull_request', draft: false });
      expect(decision.ok).toBe(false);
      expect(decision.message).toContain(`${job} ${result}`);
    }
  });

  it('requires ios on a ready pull request and on workflow_dispatch', () => {
    expect(decideGate({ ...ok, ios: 'skipped', event: 'pull_request', draft: false }).ok).toBe(false);
    expect(decideGate({ ...ok, ios: 'skipped', event: 'workflow_dispatch', draft: false }).ok).toBe(false);
    expect(decideGate({ ...ok, event: 'workflow_dispatch', draft: false }).ok).toBe(true);
  });

  it('allows a skipped ios only on drafts and branch pushes, saying iOS is pending', () => {
    for (const input of [
      { event: 'pull_request', draft: true },
      { event: 'push', draft: false },
    ]) {
      const decision = decideGate({ ...ok, ios: 'skipped', ...input });
      expect(decision.ok).toBe(true);
      expect(decision.message).toContain(IOS_PENDING);
    }
    expect(IOS_PENDING).toBe('iOS pending: mark ready for review');
  });

  it('fails when the changes job did not succeed', () => {
    expect(decideGate({ ...ok, changes: 'failure', event: 'pull_request', draft: false })).toEqual({ ok: false, message: 'gate: FAIL (changes failure)' });
    expect(decideGate({ ...ok, changes: 'skipped', docsOnly: true, event: 'pull_request', draft: false }).ok).toBe(false);
  });

  it('passes a documentation-only change on static alone, with the device jobs skipped', () => {
    const skipped = { 'android-build': 'skipped', android: 'skipped', 'android-16kb': 'skipped', ios: 'skipped' } as const;
    for (const event of ['pull_request', 'push', 'workflow_dispatch']) {
      expect(decideGate({ ...ok, ...skipped, docsOnly: true, event, draft: false })).toEqual({ ok: true, message: `gate: PASS (${DOCS_ONLY})` });
    }
    expect(decideGate({ ...ok, ...skipped, docsOnly: true, static: 'failure', event: 'pull_request', draft: false })).toEqual({
      ok: false,
      message: 'gate: FAIL (static failure)',
    });
    expect(decideGate({ ...ok, ...skipped, docsOnly: true, android: 'failure', event: 'push', draft: false }).ok).toBe(false);
  });

  it('still needs every device job when the change is not documentation only', () => {
    const decision = decideGate({ ...ok, 'android-build': 'skipped', android: 'skipped', event: 'pull_request', draft: false });
    expect(decision.ok).toBe(false);
  });

  it('is red on a real ios test failure, even on a draft', () => {
    expect(decideGate({ ...ok, ios: 'failure', iosFailureKind: 'test', event: 'pull_request', draft: true }).ok).toBe(false);
    // An unknown kind (no output: the classifier did not run) blocks too.
    expect(decideGate({ ...ok, ios: 'failure', event: 'pull_request', draft: false })).toEqual({ ok: false, message: 'gate: FAIL (ios failure)' });
  });

  it('only warns on ios infrastructure outcomes (001 FR-020, amended 2026-12-17)', () => {
    const cancelled = decideGate({ ...ok, ios: 'cancelled', event: 'pull_request', draft: false });
    expect(cancelled).toEqual({ ok: true, message: `gate: PASS; ${IOS_INFRA}: ios cancelled (job timeout or no macOS runner)` });
    const simctl = decideGate({ ...ok, ios: 'failure', iosFailureKind: 'infra', event: 'workflow_dispatch', draft: false });
    expect(simctl).toEqual({ ok: true, message: `gate: PASS; ${IOS_INFRA}: ios failed only on simulator commands timing out` });
  });

  it('fails when ios was cancelled after a real failure (010 A-53)', () => {
    const decision = decideGate({ ...ok, ios: 'cancelled', iosFailureKind: 'test', event: 'pull_request', draft: false });
    expect(decision).toEqual({ ok: false, message: 'gate: FAIL (ios cancelled after a real failure)' });
  });

  it('still fails on an Android failure when ios only warns', () => {
    const decision = decideGate({ ...ok, android: 'failure', ios: 'cancelled', event: 'pull_request', draft: false });
    expect(decision.ok).toBe(false);
    expect(decision.message).toBe('gate: FAIL (android failure)');
  });
});

describe('decideGate: android-16kb (009 contracts/ci-amendments.md)', () => {
  it('fails the gate when android-16kb fails', () => {
    const decision = decideGate({ ...ok, 'android-16kb': 'failure', event: 'pull_request', draft: false });
    expect(decision).toEqual({ ok: false, message: 'gate: FAIL (android-16kb failure)' });
  });

  it('allows a skipped android-16kb only for documentation-only changes', () => {
    expect(decideGate({ ...ok, 'android-16kb': 'skipped', event: 'push', draft: false }).ok).toBe(false);
    const skipped = { 'android-build': 'skipped', android: 'skipped', 'android-16kb': 'skipped', ios: 'skipped' } as const;
    expect(decideGate({ ...ok, ...skipped, docsOnly: true, event: 'pull_request', draft: false }).ok).toBe(true);
    expect(decideGate({ ...ok, ...skipped, 'android-16kb': 'failure', docsOnly: true, event: 'pull_request', draft: false }).ok).toBe(false);
  });
});

describe('jobResult', () => {
  it('reads an abandoned job (no runner, run 50074150401) as cancelled and anything unknown as failure', () => {
    const needs = { ios: { result: 'abandoned', outputs: {} }, android: { result: 'weird' }, static: { result: 'success' } };
    expect(jobResult(needs, 'ios')).toBe('cancelled');
    expect(jobResult(needs, 'android')).toBe('failure');
    expect(jobResult(needs, 'missing')).toBe('failure');
    expect(jobResult(needs, 'static')).toBe('success');
  });
});
