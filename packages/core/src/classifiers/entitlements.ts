// Entitlements (003 contracts/classifiers.md § Entitlements; data-model.md Entitlements,
// EntitlementStatus). 006's PremiumController (premium/controller.ts) is the real status source.
import type { Catalogue } from './definition.ts';

export interface Entitlements {
  isLocked(classifierId: string): boolean;
  /** Calls `listener` when what is locked changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export const NOTHING_LOCKED: Entitlements = {
  isLocked: () => false,
  subscribe: () => () => undefined,
};

/** Locks exactly the given IDs (test catalogues and 006's tests). */
export function lockedIds(ids: Iterable<string>): Entitlements {
  const locked = new Set(ids);
  return { isLocked: (id) => locked.has(id), subscribe: () => () => undefined };
}

/** The premium status (006 owns its source); pending stays locked (US3 AC4). */
export type EntitlementStatus = 'free' | 'pending' | 'premium';

export interface EntitlementStatusSource {
  get(): EntitlementStatus;
  subscribe(listener: () => void): () => void;
}

/** Always free, never changes: kept for tests; production uses 006's PremiumController. */
export const CONSTANT_FREE: EntitlementStatusSource = {
  get: () => 'free',
  subscribe: () => () => undefined,
};

/** A premium-tier classifier is locked unless the status is premium (FR-003, FR-005). */
export function premiumEntitlements(source: EntitlementStatusSource, catalogue: Catalogue): Entitlements {
  const premium = new Set(catalogue.filter((c) => c.tier === 'premium').map((c) => c.id));
  return {
    isLocked: (id) => premium.has(id) && source.get() !== 'premium',
    subscribe: (listener) => source.subscribe(listener),
  };
}
