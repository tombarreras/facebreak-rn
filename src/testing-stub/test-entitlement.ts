// Production replacement for src/testing/test-entitlement.ts (metro.config.js, 001 research A-34).
// Same exports: always the constant free status whatever is asked (003 research A-7; 006 replaces it).
import type { EntitlementStatus, EntitlementStatusSource } from '@facebreak/core';
import { CONSTANT_FREE } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_ENTITLEMENT_KIND = 'test-entitlement-stub';

export interface TestEntitlementSource extends EntitlementStatusSource {
  readonly kind: string;
}

export function createTestEntitlementSource(_status?: EntitlementStatus): TestEntitlementSource {
  return { kind: TEST_ENTITLEMENT_KIND, get: () => CONSTANT_FREE.get(), subscribe: (listener) => CONSTANT_FREE.subscribe(listener) };
}
