// The injectable entitlement status (003 contracts/test-launch.md `entitlement`, FR-003, FR-005).
// Test-only: production builds replace this module with src/testing-stub/test-entitlement.ts, which
// always returns the constant free status (research A-7).
import type { EntitlementStatus, EntitlementStatusSource } from '@facebreak/core';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_ENTITLEMENT_KIND = 'FACEBREAK_TEST_ENTITLEMENT';

export interface TestEntitlementSource extends EntitlementStatusSource {
  readonly kind: string;
}

/** A source fixed at the launch argument's status for the whole run. */
export function createTestEntitlementSource(status: EntitlementStatus): TestEntitlementSource {
  return { kind: TEST_ENTITLEMENT_KIND, get: () => status, subscribe: () => () => undefined };
}
