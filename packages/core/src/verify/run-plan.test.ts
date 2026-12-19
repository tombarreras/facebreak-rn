import { describe, expect, it } from '@jest/globals';

import type { Host } from './run-plan.ts';
import { CHECKS } from './check-ids.ts';
import { planRun, VerifyArgumentError } from './run-plan.ts';

const windows: Host = { os: 'windows', iosAvailable: false, androidAvailable: true };
const mac: Host = { os: 'macos', iosAvailable: true, androidAvailable: true };

function skipped(plan: ReturnType<typeof planRun>) {
  return Object.fromEntries(plan.steps.filter((s) => s.action === 'skip').map((s) => [s.id, s.reason]));
}

function toRun(plan: ReturnType<typeof planRun>) {
  return plan.steps.filter((s) => s.action === 'run').map((s) => s.id);
}

describe('planRun', () => {
  it('fast mode marks every device and build check not-run with reason "fast mode"', () => {
    const plan = planRun({ mode: 'fast', host: mac });
    expect(skipped(plan)).toEqual({
      'build-android': 'fast mode',
      'native-16kb': 'fast mode',
      'permissions-android': 'fast mode',
      'golden-android': 'fast mode',
      'golden-still-android': 'fast mode',
      'golden-share-android': 'fast mode',
      'e2e-android': 'fast mode',
      'e2e-android-16kb': 'fast mode',
      'build-ios': 'fast mode',
      'permissions-ios': 'fast mode',
      'golden-ios': 'fast mode',
      'golden-still-ios': 'fast mode',
      'golden-share-ios': 'fast mode',
      'e2e-ios': 'fast mode',
    });
    expect(toRun(plan)).toEqual(['typecheck', 'lint', 'core-boundary', 'unit', 'release-guard', 'secrets', 'licenses', 'golden-preflight']);
  });

  it('full mode on a host without iOS marks every iOS check not-run, never run', () => {
    const plan = planRun({ mode: 'full', host: windows });
    expect(skipped(plan)).toEqual({
      'build-ios': 'iOS unavailable on this host',
      'permissions-ios': 'iOS unavailable on this host',
      'golden-ios': 'iOS unavailable on this host',
      'golden-still-ios': 'iOS unavailable on this host',
      'golden-share-ios': 'iOS unavailable on this host',
      'e2e-ios': 'iOS unavailable on this host',
    });
    expect(toRun(plan)).toContain('e2e-android');
  });

  it('fast mode on a host without iOS still reports the iOS checks as unavailable', () => {
    const plan = planRun({ mode: 'fast', host: windows });
    expect(skipped(plan)['build-ios']).toBe('iOS unavailable on this host');
  });

  it('full mode on macOS runs every check in contract order', () => {
    const plan = planRun({ mode: 'full', host: mac });
    expect(toRun(plan)).toEqual(CHECKS.map((c) => c.id));
    expect(plan.gate).toBe(true);
  });

  it('--only keeps only the listed IDs, in contract order, and is not a completion gate', () => {
    const plan = planRun({ mode: 'full', host: windows, only: ['unit', 'typecheck'] });
    expect(plan.steps.map((s) => s.id)).toEqual(['typecheck', 'unit']);
    expect(plan.gate).toBe(false);
  });

  it('fast mode is not a completion gate', () => {
    expect(planRun({ mode: 'fast', host: mac }).gate).toBe(false);
  });

  it('--platform android drops the iOS device checks', () => {
    const plan = planRun({ mode: 'full', host: mac, platform: 'android' });
    const ids = plan.steps.map((s) => s.id);
    expect(ids).not.toContain('build-ios');
    expect(ids).not.toContain('golden-ios');
    expect(ids).not.toContain('e2e-ios');
    expect(ids).toContain('unit');
    expect(ids).toContain('e2e-android');
  });

  it('--platform ios drops the Android device checks', () => {
    const ids = planRun({ mode: 'full', host: mac, platform: 'ios' }).steps.map((s) => s.id);
    expect(ids).not.toContain('build-android');
    expect(ids).toContain('e2e-ios');
  });

  it('an unknown ID in --only is an argument error', () => {
    expect(() => planRun({ mode: 'full', host: mac, only: ['unit', 'compile'] })).toThrow(VerifyArgumentError);
    expect(() => planRun({ mode: 'full', host: mac, only: ['compile'] })).toThrow(/compile/);
  });

  it('an empty --only list is an argument error', () => {
    expect(() => planRun({ mode: 'full', host: mac, only: [] })).toThrow(VerifyArgumentError);
  });
});

describe('planRun --job (009 contracts/verify-cli-amendments.md)', () => {
  // 007 adds the licenses check to the static job (a spec change: seven static checks).
  it('--job static runs the seven static checks in full mode, with no platform', () => {
    const plan = planRun({ mode: 'fast', host: windows, job: 'static' });
    expect(toRun(plan)).toEqual(['typecheck', 'lint', 'core-boundary', 'unit', 'release-guard', 'secrets', 'licenses']);
    expect(plan.mode).toBe('full');
    expect(plan.job).toBe('static');
    expect(plan.platform).toBeUndefined();
    expect(plan.gate).toBe(false);
  });

  it('--job android-build selects the android-build checks with platform android', () => {
    const plan = planRun({ mode: 'full', host: windows, job: 'android-build' });
    expect(plan.steps.map((s) => s.id)).toEqual(CHECKS.filter((c) => c.ciJob === 'android-build').map((c) => c.id));
    expect(plan.steps.map((s) => s.id)).toEqual(expect.arrayContaining(['golden-preflight', 'build-android']));
    expect(plan.platform).toBe('android');
  });

  it('--job ios selects the iOS checks with platform ios', () => {
    const plan = planRun({ mode: 'full', host: mac, job: 'ios' });
    expect(toRun(plan)).toEqual(['build-ios', 'permissions-ios', 'golden-ios', 'golden-still-ios', 'golden-share-ios', 'e2e-ios']);
    expect(plan.platform).toBe('ios');
  });

  it('--job together with --only is an argument error', () => {
    expect(() => planRun({ mode: 'full', host: mac, job: 'static', only: ['unit'] })).toThrow(/--job cannot be combined with --only/);
  });

  it('an unknown job is an argument error listing the valid jobs', () => {
    expect(() => planRun({ mode: 'full', host: mac, job: 'android-emulator' })).toThrow(VerifyArgumentError);
    expect(() => planRun({ mode: 'full', host: mac, job: 'android-emulator' })).toThrow(/static, android-build, android, android-16kb, ios/);
  });

  it('a --platform that contradicts the job is an argument error', () => {
    expect(() => planRun({ mode: 'full', host: mac, job: 'ios', platform: 'android' })).toThrow(VerifyArgumentError);
  });
});
