// Production replacement for src/testing/fake-store.ts (metro.config.js, 001 research A-34). Same
// exports: always the real store, whatever is asked; no fake, no controls, and no reset or grant path
// (006 FR-032).
import type { AppVariant, EntitlementCachePort, EntitlementStatus, StorePort } from '@facebreak/core';

import type { StoreLaunchOptions } from '../adapters/launch-args';

/** Not the test-only marker: production bundles must never contain it. */
export const FAKE_STORE_KIND = 'fake-store-stub';

export type StoreKind = 'fake' | 'real' | 'real-store-stub';
export type CacheStatus = 'none' | EntitlementStatus;

export interface RealStoreSetup {
  readonly store: StorePort;
  readonly packageName: string;
}

type Control = () => void;

export interface FakeStoreControls {
  readonly pendingCompletes: () => void;
  readonly pendingDeclined: () => void;
  readonly revoke: () => void;
  readonly online: () => void;
  readonly reset: Control;
  readonly counters: () => { readonly acks: number; readonly queries: number };
  readonly cacheStatus: () => CacheStatus;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface StoreSetup {
  readonly kind: StoreKind;
  readonly store: StorePort;
  readonly packageName: string;
  readonly cache: EntitlementCachePort;
  readonly retryMs?: number;
  readonly controls: FakeStoreControls | null;
}

export interface StoreSetupOptions {
  readonly store?: StoreLaunchOptions;
  readonly variant: AppVariant;
}

export function createStoreSetup(_options: StoreSetupOptions, real: () => RealStoreSetup, cache: EntitlementCachePort, _nowMs?: () => number): StoreSetup {
  const realStore = real();
  return { kind: 'real-store-stub', store: realStore.store, packageName: realStore.packageName, cache, controls: null };
}
