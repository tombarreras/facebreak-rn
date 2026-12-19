// Test support: a PremiumController over the fake store, as test builds have it (006).
import type { EntitlementCachePort, EntitlementRecord } from '@facebreak/core';
import { parseFakeStoreScript, PREMIUM_PRODUCT_ID, PremiumController } from '@facebreak/core';

import type { FakeStoreControls } from '../../../testing/fake-store';
import { createStoreSetup } from '../../../testing/fake-store';

export class MemoryEntitlementCache implements EntitlementCachePort {
  value: EntitlementRecord | null = null;
  read(): EntitlementRecord | null {
    return this.value;
  }
  write(record: EntitlementRecord | null): Promise<void> {
    this.value = record;
    return Promise.resolve();
  }
}

export function fakePremium(args: Record<string, string> = {}): { premium: PremiumController; controls: FakeStoreControls } {
  const setup = createStoreSetup({ store: { script: parseFakeStoreScript(args) }, variant: 'test' }, () => {
    throw new Error('no real store in tests');
  }, new MemoryEntitlementCache());
  if (!setup.controls) throw new Error('expected the fake store');
  const premium = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock: { now: () => Date.now(), setTimer: () => () => undefined },
    sessionId: 's1',
    expected: { productId: PREMIUM_PRODUCT_ID, packageName: setup.packageName },
  });
  return { premium, controls: setup.controls };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Premium, then revoked: one `lost` notice queued. */
export async function lostPremium(): Promise<PremiumController> {
  const { premium, controls } = fakePremium({ storeOwned: 'owned' });
  premium.start();
  await wait(50);
  controls.revoke();
  await wait(50);
  if (premium.state.notices.length !== 1) throw new Error('expected one notice');
  return premium;
}
