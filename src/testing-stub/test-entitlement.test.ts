import { createTestEntitlementSource, TEST_ENTITLEMENT_KIND } from './test-entitlement';

describe('src/testing-stub/test-entitlement.ts (003 research A-7)', () => {
  it('reports free whatever is asked, without the test-only marker', () => {
    for (const status of ['premium', 'pending', undefined] as const) {
      const source = createTestEntitlementSource(status);
      expect(source.kind).toBe(TEST_ENTITLEMENT_KIND);
      expect(source.get()).toBe('free');
    }
    expect(TEST_ENTITLEMENT_KIND).not.toContain('FACEBREAK_');
  });
});
