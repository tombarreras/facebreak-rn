// Production replacement for src/testing/test-catalogue.ts (metro.config.js, 001 research A-34).
// Same exports: the production catalogue whatever is asked, with the premium classifiers locked
// unless the entitlement status source says premium, and the real premium entry point (006
// contracts/premium-ui.md § Wiring: until 006 this stub used CONSTANT_FREE, 003 A-7).
import type { Catalogue, EntitlementStatusSource, Entitlements, OpenPremium } from '@facebreak/core';
import { CATALOGUE, CONSTANT_FREE, premiumEntitlements } from '@facebreak/core';

import type { CatalogueArgument } from '../adapters/launch-args';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_CATALOGUE_KIND = 'test-catalogue-stub';

export interface CatalogueSetup {
  readonly kind: string;
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  readonly openPremium?: OpenPremium;
}

export const TEST_TOP_LABEL = undefined;
export const TEST_LOCKED = undefined;
export const TEST_CATALOGUE: Catalogue = CATALOGUE;

export function createCatalogueSetup(_choice?: CatalogueArgument, onPremium?: OpenPremium, status: EntitlementStatusSource = CONSTANT_FREE): CatalogueSetup {
  return { kind: 'default', catalogue: CATALOGUE, entitlements: premiumEntitlements(status, CATALOGUE), ...(onPremium ? { openPremium: onPremium } : {}) };
}
