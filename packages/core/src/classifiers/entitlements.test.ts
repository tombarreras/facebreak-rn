import { describe, expect, it, jest } from '@jest/globals';

import { CATALOGUE } from './catalogue.ts';
import type { EntitlementStatus, EntitlementStatusSource } from './entitlements.ts';
import { CONSTANT_FREE, lockedIds, NOTHING_LOCKED, premiumEntitlements } from './entitlements.ts';

describe('NOTHING_LOCKED', () => {
  it('locks no classifier', () => {
    for (const id of [...CATALOGUE.map((c) => c.id), 'anything']) expect(NOTHING_LOCKED.isLocked(id)).toBe(false);
  });

  it('returns a working unsubscribe and never notifies', () => {
    const listener = jest.fn();
    const unsubscribe = NOTHING_LOCKED.subscribe(listener);
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('lockedIds', () => {
  it('locks exactly the given IDs', () => {
    const e = lockedIds(['x']);
    expect(e.isLocked('x')).toBe(true);
    expect(e.isLocked('age')).toBe(false);
    expect(typeof e.subscribe(() => undefined)).toBe('function');
  });
});

/** A status source the test changes. */
function source(initial: EntitlementStatus): EntitlementStatusSource & { set(s: EntitlementStatus): void } {
  let status = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    set(s) {
      status = s;
      for (const l of listeners) l();
    },
  };
}

describe('premiumEntitlements (contracts/classifiers.md § Entitlements)', () => {
  it.each(['free', 'pending'] as const)('locks the premium tier when the status is %s (US3 AC4)', (status) => {
    const e = premiumEntitlements(source(status), CATALOGUE);
    expect(CATALOGUE.filter((c) => e.isLocked(c.id)).map((c) => c.id)).toEqual(['ancestry', 'character-flaws']);
  });

  it('locks nothing when premium, and never locks unknown IDs', () => {
    const e = premiumEntitlements(source('premium'), CATALOGUE);
    expect(CATALOGUE.some((c) => e.isLocked(c.id))).toBe(false);
    expect(premiumEntitlements(source('free'), CATALOGUE).isLocked('unknown')).toBe(false);
  });

  it('follows the source and forwards its changes until unsubscribed', () => {
    const s = source('free');
    const e = premiumEntitlements(s, CATALOGUE);
    const listener = jest.fn();
    const unsubscribe = e.subscribe(listener);
    s.set('premium');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(e.isLocked('ancestry')).toBe(false);
    unsubscribe();
    s.set('free');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(e.isLocked('ancestry')).toBe(true);
  });
});

describe('CONSTANT_FREE', () => {
  it('is free and never calls back', () => {
    expect(CONSTANT_FREE.get()).toBe('free');
    const listener = jest.fn();
    CONSTANT_FREE.subscribe(listener)();
    expect(listener).not.toHaveBeenCalled();
  });
});
