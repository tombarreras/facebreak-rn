// Production replacement for src/testing/test-catalogue.ts (metro.config.js, 001 research A-34).
// Same exports: the production catalogue, premium classifiers locked for the free status (003
// research A-7) and no premium entry point, whatever is asked.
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

export function createCatalogueSetup(_choice?: CatalogueArgument, _onPremium?: () => void, _status?: EntitlementStatusSource): CatalogueSetup {
  return { kind: 'default', catalogue: CATALOGUE, entitlements: premiumEntitlements(CONSTANT_FREE, CATALOGUE) };
}
