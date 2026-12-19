// The process-wide premium controller (006 contracts/premium-ui.md § Wiring; research §7): one
// PremiumController per process, built from the store of this build (the fake store in test builds,
// the real store otherwise, A-14), the entitlement file, a real clock and a new session ID. It follows
// the app's foreground state (FR-007) and starts once.
import type { AppVariant, EntitlementCachePort, OpenPremium, PremiumClock } from '@facebreak/core';
import { PREMIUM_PRODUCT_ID, PremiumController } from '@facebreak/core';
import type { AppStateStatus, NativeEventSubscription } from 'react-native';
import { AppState } from 'react-native';

import type { LaunchConfig } from '../../adapters/launch-args';
import { FileEntitlementCache } from '../../adapters/store/entitlement-file';
import { createRealStore } from '../../adapters/store/real-store';
import type { RealStoreSetup, StoreSetup } from '../../testing/fake-store';
import { createStoreSetup } from '../../testing/fake-store';

export interface PremiumServices {
  readonly controller: PremiumController;
  /** Which store, and the fake store's controls in test builds (null otherwise). */
  readonly setup: StoreSetup;
}

export interface AppStatePort {
  addEventListener(type: 'change', listener: (state: AppStateStatus) => void): NativeEventSubscription;
}

export interface PremiumServicesDeps {
  readonly real?: () => RealStoreSetup;
  readonly cache?: EntitlementCachePort;
  readonly clock?: PremiumClock;
  readonly sessionId?: string;
  readonly appState?: AppStatePort;
}

export const REAL_CLOCK: PremiumClock = {
  now: () => Date.now(),
  setTimer(atMs, fire) {
    const timer = setTimeout(fire, Math.max(0, atMs - Date.now()));
    return () => clearTimeout(timer);
  },
};

/** A new ID per process launch (data-model.md SessionContext.sessionId); never leaves the device. */
export function newSessionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function realStoreSetup(): RealStoreSetup {
  const store = createRealStore();
  return { store, packageName: store.packageName };
}

export function createPremiumServices(config: Pick<LaunchConfig, 'store'>, variant: AppVariant, deps: PremiumServicesDeps = {}): PremiumServices {
  const clock = deps.clock ?? REAL_CLOCK;
  const setup = createStoreSetup({ ...(config.store ? { store: config.store } : {}), variant }, deps.real ?? realStoreSetup, deps.cache ?? new FileEntitlementCache(), () => clock.now());
  const controller = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock,
    sessionId: deps.sessionId ?? newSessionId(),
    ...(setup.retryMs !== undefined ? { retryMs: setup.retryMs } : {}),
    expected: { productId: PREMIUM_PRODUCT_ID, packageName: setup.packageName },
  });
  const appState = deps.appState ?? AppState;
  controller.start();
  appState.addEventListener('change', (state) => (state === 'active' ? controller.foreground() : controller.background()));
  return { controller, setup };
}

let shared: PremiumServices | null = null;

/** One per process, shared by every screen. */
export function sharedPremium(config: Pick<LaunchConfig, 'store'>, variant: AppVariant, deps?: PremiumServicesDeps): PremiumServices {
  shared ??= createPremiumServices(config, variant, deps);
  return shared;
}

/** Tests only. */
export function resetPremiumServices(): void {
  shared?.controller.dispose();
  shared = null;
}

// --- navigation (contracts/premium-ui.md: a callback set by app/index.tsx) -----------------------

let navigator: OpenPremium | null = null;

/** app/index.tsx sets the router push; null when it unmounts. */
export function setPremiumNavigator(next: OpenPremium | null): void {
  navigator = next;
}

/** The route for the Premium screen, with the locked classifier that opened it (FR-028). */
export function premiumHref(requestedId?: string): `/premium${string}` {
  return requestedId ? `/premium?from=${encodeURIComponent(requestedId)}` : '/premium';
}

/** The premium entry point (indicator, locked classifier, 007's Settings entry): opens /premium. */
export const openPremium: OpenPremium = (requestedId) => {
  navigator?.(requestedId);
};
