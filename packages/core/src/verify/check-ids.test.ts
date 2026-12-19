import { describe, expect, it } from '@jest/globals';

import { CHECK_IDS, CHECKS, CI_JOBS, checkById, checksForJob, isCheckId, isCiJob } from './check-ids.ts';

// contracts/verify-cli.md, "Checks, in run order", with the ciJob column of 009
// contracts/verify-cli-amendments.md.
const CONTRACT = [
  ['typecheck', ['fast', 'full'], false, [], 'static'],
  ['lint', ['fast', 'full'], false, [], 'static'],
  ['core-boundary', ['fast', 'full'], false, [], 'static'],
  ['unit', ['fast', 'full'], false, [], 'static'],
  ['release-guard', ['fast', 'full'], false, [], 'static'],
  ['secrets', ['fast', 'full'], false, [], 'static'],
  // 007 contracts/licenses-build.md § Verify check.
  ['licenses', ['fast', 'full'], false, [], 'static'],
  ['golden-preflight', ['fast', 'full'], false, [], 'android-build'],
  ['build-android', ['full'], false, [], 'android-build'],
  ['native-16kb', ['full'], false, ['build-android'], 'android-build'],
  ['permissions-android', ['full'], false, ['build-android'], 'android-build'],
  ['golden-android', ['full'], false, ['golden-preflight', 'build-android'], 'android'],
  ['golden-still-android', ['full'], false, ['build-android'], 'android'],
  // 005 contracts/test-launch.md § Verify additions.
  ['golden-share-android', ['full'], false, ['build-android'], 'android'],
  ['e2e-android', ['full'], false, ['build-android'], 'android'],
  ['e2e-android-16kb', ['full'], false, ['build-android'], 'android-16kb'],
  ['build-ios', ['full'], true, [], 'ios'],
  ['permissions-ios', ['full'], true, ['build-ios'], 'ios'],
  ['golden-ios', ['full'], true, ['golden-preflight', 'build-ios'], 'ios'],
  ['golden-still-ios', ['full'], true, ['build-ios'], 'ios'],
  ['golden-share-ios', ['full'], true, ['build-ios'], 'ios'],
  ['e2e-ios', ['full'], true, ['build-ios'], 'ios'],
] as const;

describe('CHECKS', () => {
  it('lists exactly the contract IDs in contract order', () => {
    expect(CHECKS.map((c) => c.id)).toEqual(CONTRACT.map(([id]) => id));
    expect(CHECK_IDS).toHaveLength(CONTRACT.length);
  });

  it('derives CHECK_IDS from CHECKS, in order', () => {
    expect(CHECK_IDS).toEqual(CHECKS.map((c) => c.id));
  });

  it.each(CONTRACT)('%s has modes %j, macOnly %s, dependsOn %j and CI job %s', (id, modes, macOnly, dependsOn, ciJob) => {
    const check = checkById(id);
    expect(check.modes).toEqual(modes);
    expect(check.macOnly).toBe(macOnly);
    expect(check.dependsOn).toEqual(dependsOn);
    expect(check.ciJob).toBe(ciJob);
  });
  it('only depends on checks that run earlier', () => {
    CHECKS.forEach((check, index) => {
      for (const dep of check.dependsOn) {
        expect(CHECK_IDS.indexOf(dep)).toBeLessThan(index);
      }
    });
  });

  it('marks the on-device checks as device checks and gives them a platform', () => {
    expect(CHECKS.filter((c) => c.device).map((c) => c.id)).toEqual([
      'golden-android',
      'golden-still-android',
      'golden-share-android',
      'e2e-android',
      'e2e-android-16kb',
      'golden-ios',
      'golden-still-ios',
      'golden-share-ios',
      'e2e-ios',
    ]);
    expect(checkById('build-ios').platform).toBe('ios');
    expect(checkById('e2e-android').platform).toBe('android');
    expect(checkById('unit').platform).toBeUndefined();
  });

  it('recognises check IDs', () => {
    expect(isCheckId('unit')).toBe(true);
    expect(isCheckId('nope')).toBe(false);
    expect(() => checkById('nope' as never)).toThrow(/unknown check/);
  });
});

describe('CI jobs', () => {
  it('gives every check a CI job from the contract list', () => {
    for (const check of CHECKS) expect(CI_JOBS).toContain(check.ciJob);
    expect(isCiJob('android-16kb')).toBe(true);
    expect(isCiJob('android-emulator')).toBe(false);
  });

  it('runs golden-preflight in android-build, where the private assets are fetched', () => {
    expect(checkById('golden-preflight').ciJob).toBe('android-build');
  });

  it.each(CI_JOBS)('checksForJob(%s) returns the checks of that job in list order', (job) => {
    const expected = CONTRACT.filter((row) => row[4] === job).map(([id]) => id);
    expect(checksForJob(job).map((c) => c.id)).toEqual(expected);
  });

  it('puts the six static checks in the static job', () => {
    expect(checksForJob('static').map((c) => c.id)).toEqual(['typecheck', 'lint', 'core-boundary', 'unit', 'release-guard', 'secrets', 'licenses']);
  });
});

describe('009 checks', () => {
  it('runs native-16kb right after build-android and e2e-android-16kb right after e2e-android', () => {
    expect(CHECK_IDS.indexOf('native-16kb')).toBe(CHECK_IDS.indexOf('build-android') + 1);
    expect(CHECK_IDS.indexOf('e2e-android-16kb')).toBe(CHECK_IDS.indexOf('e2e-android') + 1);
  });

  it('defines native-16kb and e2e-android-16kb per contracts/native-16kb.md', () => {
    expect(checkById('native-16kb')).toEqual({ id: 'native-16kb', modes: ['full'], macOnly: false, dependsOn: ['build-android'], device: false, platform: 'android', ciJob: 'android-build' });
    expect(checkById('e2e-android-16kb')).toEqual({ id: 'e2e-android-16kb', modes: ['full'], macOnly: false, dependsOn: ['build-android'], device: true, platform: 'android', ciJob: 'android-16kb' });
  });
});
