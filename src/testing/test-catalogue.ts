// The test catalogue and premium entry-point double (002 FR-040; contracts/test-launch.md
// `catalogue`). Test-only: production builds replace this module with
// src/testing-stub/test-catalogue.ts, which returns the production catalogue and no premium double.
import type { Catalogue, ClassifierDefinition, EntitlementStatusSource, Entitlements, OpenPremium } from '@facebreak/core';
import { AGE, CATALOGUE, CONSTANT_FREE, formatPercent, lockedIds, premiumEntitlements } from '@facebreak/core';

import type { CatalogueArgument } from '../adapters/launch-args';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_CATALOGUE_KIND = 'FACEBREAK_TEST_CATALOGUE';

export interface CatalogueSetup {
  readonly kind: string;
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  /** The premium entry point (006: the real one, `openPremium` in src/ui/premium/premium-services.ts). */
  readonly openPremium?: OpenPremium;
}

/** Unlocked, Age model, shows the top label with its percentage: "42: 37%". */
export const TEST_TOP_LABEL: ClassifierDefinition = {
  id: 'test-top-label',
  nameKey: 'classifier.age',
  fixedName: 'Test top label',
  models: AGE.models,
  primaryCropMode: AGE.primaryCropMode,
  tier: 'free',
  gendered: false,
  display(averaged, ctx) {
    const scores = averaged.get('AgeModel5') ?? {};
    let best: [string, number] | undefined;
    for (const entry of Object.entries(scores)) if (!best || entry[1] > best[1]) best = entry;
    return best ? [`${best[0]}: ${formatPercent(best[1], ctx.locale)}`] : [];
  },
};

/** Locked: choosing it calls the premium entry point (US3 AC3). */
export const TEST_LOCKED: ClassifierDefinition = { ...TEST_TOP_LABEL, id: 'test-locked', fixedName: 'Test locked', tier: 'premium' };

export const TEST_CATALOGUE: Catalogue = [AGE, TEST_TOP_LABEL, TEST_LOCKED];

/**
 * The catalogue for the `catalogue` launch argument. `default` is the production catalogue, with
 * premium classifiers locked unless `status` says premium (003 research A-7; the `entitlement`
 * launch argument seeds the fake store behind `status` in test builds, 006 A-15). In both, `onPremium` is the premium entry point
 * double, called each time a locked entry is chosen (the diagnostics strip counts the calls,
 * 003 contracts/test-launch.md `classifiers-premium.yaml`).
 */
export function createCatalogueSetup(choice: CatalogueArgument, onPremium: OpenPremium = () => undefined, status: EntitlementStatusSource = CONSTANT_FREE): CatalogueSetup {
  if (choice === 'default') return { kind: 'default', catalogue: CATALOGUE, entitlements: premiumEntitlements(status, CATALOGUE), openPremium: onPremium };
  return { kind: TEST_CATALOGUE_KIND, catalogue: TEST_CATALOGUE, entitlements: lockedIds([TEST_LOCKED.id]), openPremium: onPremium };
}
