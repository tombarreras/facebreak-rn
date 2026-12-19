// The process-wide premium controller (006 contracts/premium-ui.md § Wiring; tasks T045).
import type { EntitlementCachePort, EntitlementRecord, PremiumClock, StorePort } from '@facebreak/core';
import { parseFakeStoreScript, PREMIUM_PRODUCT_ID, PremiumController } from '@facebreak/core';
import type { AppStateStatus } from 'react-native';

import type { AppStatePort } from './premium-services';
import { createPremiumServices, newSessionId, openPremium, REAL_CLOCK, resetPremiumServices, setPremiumNavigator, sharedPremium } from './premium-services';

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

function appState() {
  let listener: ((state: AppStateStatus) => void) | null = null;
  const port: AppStatePort = {
    addEventListener: (_type, next) => {
      listener = next;
      return { remove: () => (listener = null) };
    },
  };
  return { port, emit: (state: AppStateStatus) => listener?.(state) };
}

const clock: PremiumClock = { now: () => 1_000, setTimer: () => () => undefined };
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const realStore = (packageName = 'com.thomasjbarrerasconsulting.faces') => {
  const store: StorePort = {
    capabilities: { listsPending: true },
    queryOwned: jest.fn(() => Promise.resolve({ ok: true as const, transactions: [] })),
    restore: jest.fn(() => Promise.resolve({ ok: true as const, transactions: [] })),
    loadProduct: jest.fn(() => Promise.resolve(null)),
    purchase: jest.fn(() => Promise.resolve({ kind: 'failed' as const, failure: 'unavailable' as const })),
    finish: jest.fn(() => Promise.resolve(true)),
    onUpdate: jest.fn(() => () => undefined),
  };
  return jest.fn(() => ({ store, packageName }));
};

afterEach(() => {
  resetPremiumServices();
  setPremiumNavigator(null);
});

describe('createPremiumServices (T045)', () => {
  it('uses the fake store in test builds, starts once and answers premium for storeOwned owned', async () => {
    const real = realStore();
    const { port } = appState();
    const services = createPremiumServices({ store: { script: parseFakeStoreScript({ storeOwned: 'owned' }) } }, 'test', { real, cache: new MemoryCache(), clock, sessionId: 's1', appState: port });
    expect(services.setup.kind).toBe('fake');
    expect(services.setup.controls).not.toBeNull();
    expect(real).not.toHaveBeenCalled();
    expect(services.controller).toBeInstanceOf(PremiumController);
    expect(services.controller.state.started).toBe(true);
    await settle();
    expect(services.controller.get()).toBe('premium');
  });

  it('uses the real store elsewhere, with expected = { productId: premium, packageName }', async () => {
    const real = realStore('com.example.app');
    const services = createPremiumServices({}, 'production', { real, cache: new MemoryCache(), clock, sessionId: 's1', appState: appState().port });
    expect(services.setup.kind).toBe('real');
    expect(services.setup.controls).toBeNull();
    expect(real).toHaveBeenCalledTimes(1);
    expect(services.setup.packageName).toBe('com.example.app');
    const { store } = real.mock.results[0]?.value as { store: { queryOwned: jest.Mock } };
    expect(store.queryOwned).toHaveBeenCalledTimes(1);
    await settle();
    expect(services.controller.get()).toBe('free');
    expect(PREMIUM_PRODUCT_ID).toBe('premium');
  });

  it('takes retryMs from storeRetrySeconds (A-19)', () => {
    const services = createPremiumServices({ store: { script: parseFakeStoreScript({ storeRetrySeconds: '2' }) } }, 'test', { cache: new MemoryCache(), clock, sessionId: 's1', appState: appState().port });
    expect(services.setup.retryMs).toBe(2_000);
  });

  it('follows the app state: active → foreground, anything else → background (FR-007)', () => {
    const state = appState();
    const services = createPremiumServices({}, 'test', { cache: new MemoryCache(), clock, sessionId: 's1', appState: state.port });
    const background = jest.spyOn(services.controller, 'background');
    const foreground = jest.spyOn(services.controller, 'foreground');
    state.emit('background');
    state.emit('inactive');
    state.emit('active');
    expect(background).toHaveBeenCalledTimes(2);
    expect(foreground).toHaveBeenCalledTimes(1);
  });

  it('sharedPremium returns one controller per process', () => {
    const deps = { cache: new MemoryCache(), clock, appState: appState().port };
    const a = sharedPremium({}, 'test', deps);
    const b = sharedPremium({}, 'test', deps);
    expect(a).toBe(b);
  });

  it('a new session ID per process launch (data-model.md SessionContext.sessionId)', () => {
    expect(newSessionId()).not.toBe(newSessionId());
  });

  it('the real clock fires a timer at the given time and cancels it', () => {
    jest.useFakeTimers();
    try {
      const fire = jest.fn();
      REAL_CLOCK.setTimer(Date.now() + 1_000, fire);
      const cancel = REAL_CLOCK.setTimer(Date.now() + 1_000, fire);
      cancel();
      jest.advanceTimersByTime(1_000);
      expect(fire).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('openPremium (navigation callback)', () => {
  it('does nothing until a navigator is set, then passes the requested classifier', () => {
    expect(() => openPremium('ancestry')).not.toThrow();
    const navigate = jest.fn();
    setPremiumNavigator(navigate);
    openPremium();
    openPremium('ancestry');
    expect(navigate.mock.calls).toEqual([[undefined], ['ancestry']]);
  });
});
