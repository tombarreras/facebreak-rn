// The services shared by the live and still screens (004 research §8; tasks T018).
import { CATALOGUE, CONSTANT_FREE, MemoryPreferenceStore, premiumEntitlements } from '@facebreak/core';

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
