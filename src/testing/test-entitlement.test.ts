import { CATALOGUE, premiumEntitlements } from '@facebreak/core';

import * as stub from '../testing-stub/test-entitlement';
import { createTestEntitlementSource, TEST_ENTITLEMENT_KIND } from './test-entitlement';

describe('createTestEntitlementSource (003 contracts/test-launch.md)', () => {
  it.each(['free', 'pending', 'premium'] as const)('returns a source fixed at %s', (status) => {
    const source = createTestEntitlementSource(status);
    expect(source.get()).toBe(status);
    expect(source.kind).toBe('FACEBREAK_TEST_ENTITLEMENT');
    const listener = jest.fn();
    source.subscribe(listener)();
    expect(listener).not.toHaveBeenCalled();
  });

  it('drives premiumEntitlements', () => {
    expect(premiumEntitlements(createTestEntitlementSource('premium'), CATALOGUE).isLocked('ancestry')).toBe(false);
    expect(premiumEntitlements(createTestEntitlementSource('pending'), CATALOGUE).isLocked('ancestry')).toBe(true);
  });

  it('carries the release-guard marker', () => {
    expect(TEST_ENTITLEMENT_KIND).toBe('FACEBREAK_TEST_ENTITLEMENT');
  });
});

describe('src/testing-stub/test-entitlement.ts', () => {
  it('is always free, whatever is asked (research A-7)', () => {
    expect(stub.createTestEntitlementSource('premium').get()).toBe('free');
    expect(stub.TEST_ENTITLEMENT_KIND).not.toMatch(/^FACEBREAK_/);
  });
});
