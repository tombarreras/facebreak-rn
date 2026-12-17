// Production replacement for src/testing/test-catalogue.ts (metro.config.js, 001 research A-34).
// Same exports: the 002 catalogue, nothing locked and no premium entry point, whatever is asked.
import type { Catalogue, Entitlements, OpenPremium } from '@facebreak/core';
import { CATALOGUE_002, NOTHING_LOCKED } from '@facebreak/core';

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
export const TEST_CATALOGUE: Catalogue = CATALOGUE_002;

export function createCatalogueSetup(_choice?: CatalogueArgument, _onPremium?: () => void): CatalogueSetup {
  return { kind: 'default', catalogue: CATALOGUE_002, entitlements: NOTHING_LOCKED };
}
