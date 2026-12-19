// The services shared by the live and still screens (004 research §8; tasks T018).
import type { EntitlementCachePort, EntitlementRecord } from '@facebreak/core';
import { CATALOGUE, CONSTANT_FREE, MemoryPreferenceStore, parseFakeStoreScript, premiumEntitlements, PremiumController, SELECTED_CLASSIFIER_KEY } from '@facebreak/core';

import { createStoreSetup } from '../testing/fake-store';

import type { AppServicesDeps } from './app-services';
import { createAppServices, getAppServices, resetAppServices } from './app-services';

function deps(overrides: Partial<AppServicesDeps> = {}): Omit<AppServicesDeps, 'loadModel' | 'createDetector' | 'openPremium'> & { loadModel: jest.Mock; createDetector: jest.Mock; openPremium: jest.Mock } {
  return {
    catalogue: CATALOGUE,
    entitlements: premiumEntitlements(CONSTANT_FREE, CATALOGUE),
    preferences: new MemoryPreferenceStore(),
    loadModel: jest.fn(() => Promise.resolve({ run: jest.fn(() => Promise.resolve({ a: 1 })) })),
    createDetector: jest.fn(() => jest.fn(() => Promise.resolve([]))),
    openPremium: jest.fn(),
    ...overrides,
  } as Omit<AppServicesDeps, 'loadModel' | 'createDetector' | 'openPremium'> & { loadModel: jest.Mock; createDetector: jest.Mock; openPremium: jest.Mock };
}

describe('AppServices', () => {
  afterEach(() => resetAppServices());

  it('getAppServices returns one instance per process', () => {
    const create = jest.fn(() => createAppServices(deps()));
    const a = getAppServices(create);
    const b = getAppServices(create);
    expect(a).toBe(b);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('a selection change is seen by two subscribers (FR-018)', async () => {
    const services = createAppServices(deps());
    await services.startSelection();
    const live = jest.fn();
    const still = jest.fn();
    services.selection.subscribe(live);
    services.selection.subscribe(still);
    expect(services.choose('gender')).toEqual({ openedPremium: false });
    expect(live).toHaveBeenCalledWith('gender');
    expect(still).toHaveBeenCalledWith('gender');
    expect(services.selection.selectedId).toBe('gender');
  });

  it('reads the saved selection once for both screens', async () => {
    const preferences = new MemoryPreferenceStore();
    const read = jest.spyOn(preferences, 'read');
    const services = createAppServices(deps({ preferences }));
    const first = services.startSelection();
    expect(services.startSelection()).toBe(first);
    await first;
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('loads each model once for two consumers', async () => {
    const d = deps();
    const services = createAppServices(d);
    await Promise.all([services.models.ensure(['AgeModel5']), services.models.ensure(['AgeModel5', 'GenderModel2'])]);
    await services.models.ensure(['AgeModel5']);
    expect(d.loadModel).toHaveBeenCalledTimes(2);
    expect(services.models.has('AgeModel5')).toBe(true);
    await expect(services.models.classify('AgeModel5', new Uint8Array(1))).resolves.toEqual({ a: 1 });
    await expect(services.models.classify('EyeColorModel3', new Uint8Array(1))).rejects.toThrow(/not loaded/);
  });

  it('a failed load rejects and is tried again next time', async () => {
    const d = deps();
    d.loadModel.mockRejectedValueOnce(new Error('load'));
    const services = createAppServices(d);
    await expect(services.models.ensure(['AgeModel5'])).rejects.toThrow('load');
    await services.models.ensure(['AgeModel5']);
    expect(d.loadModel).toHaveBeenCalledTimes(2);
  });

  it('one detector per performance mode', () => {
    const d = deps();
    const services = createAppServices(d);
    expect(services.createDetector('fast')).toBe(services.createDetector('fast'));
    expect(services.createDetector('accurate')).not.toBe(services.createDetector('fast'));
    expect(d.createDetector).toHaveBeenCalledTimes(2);
  });

  it('a locked classifier opens premium, counts it and keeps the selection (A-18)', async () => {
    const d = deps();
    const services = createAppServices(d);
    await services.startSelection();
    const counted = jest.fn();
    services.premiumRequests.subscribe(counted);
    expect(services.choose('ancestry')).toEqual({ openedPremium: true });
    expect(d.openPremium).toHaveBeenCalledTimes(1);
    expect(services.premiumRequests.get()).toBe(1);
    expect(counted).toHaveBeenCalledTimes(1);
    expect(services.selection.selectedId).toBe('age');
  });
});

describe('AppServices interactions (005 FR-029, A-17; tasks T017)', () => {
  afterEach(() => resetAppServices());

  it('is an InteractionSink shared by both screens; a call only counts (no-op until 007)', () => {
    const d = deps();
    const services = getAppServices(() => createAppServices(d));
    const listener = jest.fn();
    services.interactions.subscribe(listener);
    expect(services.interactions.get()).toBe(0);
    const sink: { nonClassifierInteraction(): void } = services.interactions;
    sink.nonClassifierInteraction();
    sink.nonClassifierInteraction();
    expect(services.interactions.get()).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);
    // Nothing else reacts: no premium request, no model load, no premium screen.
    expect(services.premiumRequests.get()).toBe(0);
    expect(d.loadModel).not.toHaveBeenCalled();
    expect(d.openPremium).not.toHaveBeenCalled();
    expect(getAppServices(() => createAppServices(deps())).interactions).toBe(services.interactions);
  });
});

// --- 006 (contracts/premium-ui.md § Wiring; tasks T046, T060, T079) ---------------------------------

class MemoryCache implements EntitlementCachePort {
  value: EntitlementRecord | null = null;
  read(): EntitlementRecord | null {
    return this.value;
  }
  write(record: EntitlementRecord | null): Promise<void> {
    this.value = record;
    return Promise.resolve();
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

/** A controller over the fake store, as test builds have it. */
function premiumFor(args: Record<string, string> = {}, cache: EntitlementCachePort = new MemoryCache()) {
  const setup = createStoreSetup({ store: { script: parseFakeStoreScript(args) }, variant: 'test' }, () => {
    throw new Error('no real store in tests');
  }, cache);
  if (!setup.controls) throw new Error('expected the fake store');
  const premium = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock: { now: () => Date.now(), setTimer: () => () => undefined },
    sessionId: 's1',
    expected: { productId: 'premium', packageName: setup.packageName },
  });
  return { premium, controls: setup.controls };
}

function premiumServices(args: Record<string, string> = {}, saved: string | null = null) {
  const { premium, controls } = premiumFor(args);
  const d = deps({
    entitlements: premiumEntitlements(premium, CATALOGUE),
    premium,
    preferences: new MemoryPreferenceStore(saved === null ? {} : { [SELECTED_CLASSIFIER_KEY]: saved }),
  });
  const services = createAppServices(d);
  return { services, premium, controls, d };
}

describe('AppServices premium wiring (006 T046)', () => {
  afterEach(() => resetAppServices());

  it('exposes the controller; without one the services have none and no notices', () => {
    const { services, premium } = premiumServices();
    expect(services.premium).toBe(premium);
    const plain = createAppServices(deps());
    expect(plain.premium).toBeNull();
    expect(plain.consumeNotice()).toBeNull();
  });

  it('a premium classifier saved earlier comes back once premium arrives, with no screen mounted (003 FR-035)', async () => {
    const { services, premium } = premiumServices({ storeOwned: 'owned' }, 'ancestry');
    expect(await services.startSelection()).toBe('age');
    premium.start();
    await settle();
    expect(premium.get()).toBe('premium');
    expect(services.selection.selectedId).toBe('ancestry');
  });

  it('a cached premium status unlocks Ancestry before any store answer', async () => {
    const { services, premium } = premiumServices({ entitlement: 'premium', storeQuery: 'fail' }, 'ancestry');
    expect(premium.get()).toBe('premium');
    expect(services.entitlements.isLocked('ancestry')).toBe(false);
    expect(await services.startSelection()).toBe('ancestry');
  });
});

describe('AppServices locked classifier → Premium (006 T060, US3)', () => {
  afterEach(() => resetAppServices());

  it('choose(character-flaws) while free opens premium with the ID, keeps Age and counts the request', async () => {
    const { services, d, premium } = premiumServices();
    premium.start();
    await services.startSelection();
    await settle();
    expect(services.choose('character-flaws')).toEqual({ openedPremium: true });
    expect(d.openPremium).toHaveBeenCalledWith('character-flaws');
    expect(services.selection.selectedId).toBe('age');
    expect(services.premiumRequests.get()).toBe(1);
  });

  it('premium during the visit + close selects the requested classifier (US3 AC3); close without premium keeps Age (AC2)', async () => {
    const bought = premiumServices({ storePurchase: 'success' });
    bought.premium.start();
    await bought.services.startSelection();
    await settle();
    bought.services.choose('character-flaws');
    bought.premium.openScreen('character-flaws');
    await settle();
    bought.premium.purchase();
    await settle();
    expect(bought.premium.get()).toBe('premium');
    const id = bought.premium.closeScreen();
    expect(id).toBe('character-flaws');
    if (id) bought.services.selection.premiumGranted(id);
    expect(bought.services.selection.selectedId).toBe('character-flaws');

    const left = premiumServices();
    left.premium.start();
    await left.services.startSelection();
    left.premium.openScreen('character-flaws');
    expect(left.premium.closeScreen()).toBeNull();
    expect(left.services.selection.selectedId).toBe('age');
  });
});

describe('AppServices premium lost (006 T079, US7)', () => {
  afterEach(() => resetAppServices());

  it('a loss switches a premium selection to Age without overwriting the saved one, with a switched notice', async () => {
    const { services, premium, controls } = premiumServices({ storeOwned: 'owned' });
    premium.start();
    await services.startSelection();
    await settle();
    services.choose('ancestry');
    expect(services.selection.selectedId).toBe('ancestry');
    const prefs = services.selection;
    controls.revoke();
    await settle();
    expect(premium.get()).toBe('free');
    expect(prefs.selectedId).toBe('age');
    expect(services.consumeNotice()).toEqual({ kind: 'lost', switched: true });
    expect(services.consumeNotice()).toBeNull();
  });

  it('the saved selection is not overwritten by the switch (003 FR-039)', async () => {
    const preferences = new MemoryPreferenceStore();
    const { premium, controls } = premiumFor({ storeOwned: 'owned' });
    const services = createAppServices(deps({ entitlements: premiumEntitlements(premium, CATALOGUE), premium, preferences }));
    premium.start();
    await services.startSelection();
    await settle();
    services.choose('ancestry');
    controls.revoke();
    await settle();
    expect(services.selection.selectedId).toBe('age');
    expect(await preferences.read(SELECTED_CLASSIFIER_KEY)).toBe('ancestry');
  });

  it('a loss while a free classifier is selected says not switched', async () => {
    const { services, premium, controls } = premiumServices({ storeOwned: 'owned' });
    premium.start();
    await services.startSelection();
    await settle();
    services.choose('gender');
    controls.revoke();
    await settle();
    expect(services.selection.selectedId).toBe('gender');
    expect(services.consumeNotice()).toEqual({ kind: 'lost', switched: false });
  });

  it('a later regain in the same launch restores the saved classifier (003 FR-035)', async () => {
    const { services, premium, controls } = premiumServices({ storeOwned: 'owned', storeRestore: 'found' });
    premium.start();
    await services.startSelection();
    await settle();
    services.choose('ancestry');
    controls.revoke();
    await settle();
    expect(services.selection.selectedId).toBe('age');
    premium.openScreen();
    premium.restore();
    await settle();
    expect(premium.get()).toBe('premium');
    expect(services.selection.selectedId).toBe('ancestry');
  });
});
