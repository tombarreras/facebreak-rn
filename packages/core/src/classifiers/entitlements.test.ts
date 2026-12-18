import { describe, expect, it, jest } from '@jest/globals';

import { CATALOGUE_002 } from './catalogue.ts';
import { lockedIds, NOTHING_LOCKED } from './entitlements.ts';

describe('NOTHING_LOCKED', () => {
  it('locks no classifier', () => {
    for (const id of [...CATALOGUE_002.map((c) => c.id), 'ancestry', 'character-flaws', 'anything']) {
      expect(NOTHING_LOCKED.isLocked(id)).toBe(false);
    }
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
