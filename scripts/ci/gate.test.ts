import { decideGate, IOS_PENDING } from './gate.ts';

const ok = { static: 'success', 'android-build': 'success', android: 'success', ios: 'success' } as const;

describe('decideGate', () => {
  it('is green when all four jobs succeeded on a ready pull request', () => {
    expect(decideGate({ ...ok, event: 'pull_request', draft: false })).toEqual({ ok: true, message: 'gate: PASS' });
  });

  it.each(['static', 'android-build', 'android'] as const)('needs %s to succeed', (job) => {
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

  it('is red on any ios failure or cancellation, even on a draft', () => {
    expect(decideGate({ ...ok, ios: 'failure', event: 'pull_request', draft: true }).ok).toBe(false);
    expect(decideGate({ ...ok, ios: 'cancelled', event: 'push', draft: false }).ok).toBe(false);
  });
});
