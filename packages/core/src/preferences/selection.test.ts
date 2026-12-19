import { describe, expect, it, jest } from '@jest/globals';

import { CATALOGUE } from '../classifiers/catalogue.ts';
import type { EntitlementStatus } from '../classifiers/entitlements.ts';
import { premiumEntitlements } from '../classifiers/entitlements.ts';
import { SelectionController } from './selection.ts';
import { MemoryPreferenceStore, SELECTED_CLASSIFIER_KEY } from './store.ts';

/** A status source the test changes. */
function status(initial: EntitlementStatus) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    set(next: EntitlementStatus) {
      value = next;
      for (const l of listeners) l();
    },
  };
}

function setup(saved: string | null, initial: EntitlementStatus = 'free') {
  const store = new MemoryPreferenceStore(saved === null ? {} : { [SELECTED_CLASSIFIER_KEY]: saved });
  const source = status(initial);
  const controller = new SelectionController(CATALOGUE, premiumEntitlements(source, CATALOGUE), store);
  return { store, source, controller };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('SelectionController.start (data-model.md § State transitions)', () => {
  it.each([
    ['nothing saved', null],
    ['an unknown ID', 'no-such-classifier'],
    ['a test-catalogue ID', 'test-top-label'],
  ])('selects Age for %s, without writing', async (_name, saved) => {
    const { controller, store } = setup(saved);
    await expect(controller.start()).resolves.toBe('age');
    expect(controller.pendingSavedId).toBeNull();
    expect(store.writes).toEqual([]);
  });

  it('selects Age when the store cannot be read (FR-034)', async () => {
    const { controller, store } = setup('hair-color');
    store.failReads = true;
    await expect(controller.start()).resolves.toBe('age');
    expect(store.writes).toEqual([]);
  });

  it('restores a known unlocked ID (FR-032)', async () => {
    const { controller, store } = setup('hair-color');
    await expect(controller.start()).resolves.toBe('hair-color');
    expect(controller.selectedId).toBe('hair-color');
    expect(store.writes).toEqual([]);
  });

  it('keeps a locked saved ID pending, shows Age and opens nothing (FR-035, US5 AC2)', async () => {
    const { controller, store } = setup('ancestry');
    await expect(controller.start()).resolves.toBe('age');
    expect(controller.pendingSavedId).toBe('ancestry');
    expect(store.writes).toEqual([]);
  });

  it('restores a saved premium ID for a premium user', async () => {
    const { controller } = setup('ancestry', 'premium');
    await expect(controller.start()).resolves.toBe('ancestry');
  });
});

describe('SelectionController.userChose', () => {
  it('a locked entry changes nothing, opens premium and never writes (FR-005)', async () => {
    const { controller, store } = setup(null);
    await controller.start();
    expect(controller.userChose('ancestry')).toEqual({ selectedId: 'age', openPremium: true });
    expect(controller.userHasChosen).toBe(false);
    expect(store.writes).toEqual([]);
  });

  it('an unlocked entry is selected, saved and clears the pending ID (FR-033)', async () => {
    const { controller, store } = setup('ancestry');
    await controller.start();
    expect(controller.userChose('emotions')).toEqual({ selectedId: 'emotions', openPremium: false });
    expect(controller.userHasChosen).toBe(true);
    expect(controller.pendingSavedId).toBeNull();
    expect(store.writes).toEqual([{ key: SELECTED_CLASSIFIER_KEY, value: 'emotions' }]);
  });

  it('choosing the current entry writes nothing', async () => {
    const { controller, store } = setup(null);
    await controller.start();
    controller.userChose('age');
    expect(store.writes).toEqual([]);
  });

  it('a rejected write keeps the selection and is never surfaced (FR-034, A-4)', async () => {
    const { controller, store } = setup(null);
    await controller.start();
    store.failWrites = true;
    expect(controller.userChose('gender').selectedId).toBe('gender');
    await flush();
    expect(controller.selectedId).toBe('gender');
  });

  it('an unknown ID changes nothing', async () => {
    const { controller, store } = setup(null);
    await controller.start();
    expect(controller.userChose('nope')).toEqual({ selectedId: 'age', openPremium: false });
    expect(store.writes).toEqual([]);
  });
});

describe('SelectionController entitlement events', () => {
  it('premiumGranted is saved like a choice (FR-039)', async () => {
    const { controller, store, source } = setup(null);
    await controller.start();
    source.set('premium');
    expect(controller.premiumGranted('ancestry')).toBe('ancestry');
    expect(store.writes).toEqual([{ key: SELECTED_CLASSIFIER_KEY, value: 'ancestry' }]);
  });

  it('entitlementsChanged applies the pending ID when unlocked and the user has not chosen, without writing (US5 AC3)', async () => {
    const { controller, store, source } = setup('ancestry');
    await controller.start();
    expect(controller.entitlementsChanged()).toBe('age');
    source.set('premium');
    expect(controller.entitlementsChanged()).toBe('ancestry');
    expect(controller.pendingSavedId).toBeNull();
    expect(store.writes).toEqual([]);
  });

  it('entitlementsChanged leaves a user choice alone', async () => {
    const { controller, source } = setup('ancestry');
    await controller.start();
    controller.userChose('gender');
    source.set('premium');
    expect(controller.entitlementsChanged()).toBe('gender');
  });

  it('entitlementLost goes back to Age without writing (FR-039)', async () => {
    const { controller, store, source } = setup('ancestry', 'premium');
    await controller.start();
    source.set('free');
    expect(controller.entitlementLost()).toBe('age');
    expect(store.writes).toEqual([]);
  });

  it('a regain after entitlementLost selects the lost classifier again, without writing (006 US7, 003 FR-035)', async () => {
    const { controller, store, source } = setup(null, 'premium');
    await controller.start();
    controller.userChose('ancestry');
    source.set('free');
    expect(controller.entitlementLost()).toBe('age');
    expect(controller.entitlementsChanged()).toBe('age');
    source.set('premium');
    expect(controller.entitlementsChanged()).toBe('ancestry');
    expect(store.writes).toEqual([{ key: SELECTED_CLASSIFIER_KEY, value: 'ancestry' }]);
  });

  it('a user choice after entitlementLost is kept on a regain', async () => {
    const { controller, source } = setup('ancestry', 'premium');
    await controller.start();
    source.set('free');
    controller.entitlementLost();
    controller.userChose('gender');
    source.set('premium');
    expect(controller.entitlementsChanged()).toBe('gender');
  });

  it('entitlementLost keeps an unlocked selection', async () => {
    const { controller, source } = setup('gender', 'premium');
    await controller.start();
    source.set('free');
    expect(controller.entitlementLost()).toBe('gender');
  });

  it('never selects a locked ID and notifies subscribers on each change only', async () => {
    const { controller, source } = setup('ancestry');
    const listener = jest.fn();
    const unsubscribe = controller.subscribe(listener);
    await controller.start();
    controller.userChose('character-flaws');
    expect(listener).not.toHaveBeenCalled();
    source.set('premium');
    controller.entitlementsChanged();
    expect(listener).toHaveBeenLastCalledWith('ancestry');
    controller.userChose('gender');
    expect(listener).toHaveBeenLastCalledWith('gender');
    controller.userChose('gender');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    controller.userChose('age');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
