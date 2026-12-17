// The test catalogue and premium entry-point double (002 FR-040; contracts/test-launch.md
// `catalogue`). Test-only: production builds replace this module with
// src/testing-stub/test-catalogue.ts, which returns the 002 catalogue and no premium double.
import type { Catalogue, ClassifierDefinition, Entitlements, OpenPremium } from '@facebreak/core';
import { AGE, CATALOGUE_002, lockedIds, NOTHING_LOCKED } from '@facebreak/core';

import type { CatalogueArgument } from '../adapters/launch-args';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_CATALOGUE_KIND = 'FACEBREAK_TEST_CATALOGUE';

export interface CatalogueSetup {
  readonly kind: string;
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  /** The premium entry point; absent until 006 except in the test catalogue. */
  readonly openPremium?: OpenPremium;
}

/** Unlocked, Age model, shows the top label with its percentage: "42: 37%". */
export const TEST_TOP_LABEL: ClassifierDefinition = {
  id: 'test-top-label',
  nameKey: 'classifier.age',
  fixedName: 'Test top label',
  models: AGE.models,
  primaryCropMode: AGE.primaryCropMode,
  display(averaged) {
    const scores = averaged.get('AgeModel5') ?? {};
    let best: [string, number] | undefined;
    for (const entry of Object.entries(scores)) if (!best || entry[1] > best[1]) best = entry;
    return best ? [`${best[0]}: ${Math.round(best[1] * 100)}%`] : [];
  },
};

/** Locked: choosing it calls the premium entry point (US3 AC3). */
export const TEST_LOCKED: ClassifierDefinition = { ...TEST_TOP_LABEL, id: 'test-locked', fixedName: 'Test locked' };

export const TEST_CATALOGUE: Catalogue = [AGE, TEST_TOP_LABEL, TEST_LOCKED];

/**
 * The catalogue for the `catalogue` launch argument. With `test`, `onPremium` is called each time
 * the premium entry point is opened (the diagnostics strip counts the calls).
 */
export function createCatalogueSetup(choice: CatalogueArgument, onPremium: () => void = () => undefined): CatalogueSetup {
  if (choice === 'default') return { kind: 'default', catalogue: CATALOGUE_002, entitlements: NOTHING_LOCKED };
  return { kind: TEST_CATALOGUE_KIND, catalogue: TEST_CATALOGUE, entitlements: lockedIds([TEST_LOCKED.id]), openPremium: onPremium };
}
