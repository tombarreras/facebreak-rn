import { describe, expect, it } from '@jest/globals';

import { CHECK_IDS, CHECKS, checkById, isCheckId } from './check-ids.ts';

// contracts/verify-cli.md, "Checks, in run order".
const CONTRACT = [
  ['typecheck', ['fast', 'full'], false, []],
  ['lint', ['fast', 'full'], false, []],
  ['core-boundary', ['fast', 'full'], false, []],
  ['unit', ['fast', 'full'], false, []],
  ['release-guard', ['fast', 'full'], false, []],
  ['secrets', ['fast', 'full'], false, []],
  ['golden-preflight', ['fast', 'full'], false, []],
  ['build-android', ['full'], false, []],
  ['golden-android', ['full'], false, ['golden-preflight', 'build-android']],
  ['e2e-android', ['full'], false, ['build-android']],
  ['build-ios', ['full'], true, []],
  ['golden-ios', ['full'], true, ['golden-preflight', 'build-ios']],
  ['e2e-ios', ['full'], true, ['build-ios']],
] as const;

describe('CHECKS', () => {
  it('lists exactly the 13 contract IDs in contract order', () => {
    expect(CHECKS.map((c) => c.id)).toEqual(CONTRACT.map(([id]) => id));
    expect(CHECK_IDS).toHaveLength(13);
  });

  it.each(CONTRACT)('%s has modes %j, macOnly %s and dependsOn %j', (id, modes, macOnly, dependsOn) => {
    const check = checkById(id);
    expect(check.modes).toEqual(modes);
    expect(check.macOnly).toBe(macOnly);
    expect(check.dependsOn).toEqual(dependsOn);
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
      'e2e-android',
      'golden-ios',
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
