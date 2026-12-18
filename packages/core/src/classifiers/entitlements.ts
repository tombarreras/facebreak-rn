// Entitlements seam (contracts/catalogue.md § Entitlements). 006 replaces NOTHING_LOCKED with the
// premium rules; 002 locks nothing.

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
