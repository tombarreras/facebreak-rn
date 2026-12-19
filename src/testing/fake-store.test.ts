// The fake store (006 contracts/test-launch.md § Test-only surfaces; FR-031 to FR-033). The 003
// test-entitlement cases moved here (research A-15): the `entitlement` shorthand gives the same three
// statuses through the fake store and the cache.
import type { EntitlementCachePort, EntitlementRecord, FakeStoreScript, StorePort, StoreUpdate } from '@facebreak/core';
import { CATALOGUE, DEFAULT_FAKE_STORE_SCRIPT, parseFakeStoreScript, premiumEntitlements, PremiumController } from '@facebreak/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { File } from 'expo-file-system';

import { ENTITLEMENT_FILE_NAME, FileEntitlementCache } from '../adapters/store/entitlement-file';
import { createStoreSetup, FAKE_STORE_KIND } from './fake-store';

class MemoryCache implements EntitlementCachePort {
  value: EntitlementRecord | null = null;
  writes: (EntitlementRecord | null)[] = [];
  read(): EntitlementRecord | null {
    return this.value;
  }
  write(record: EntitlementRecord | null): Promise<void> {
    this.writes.push(record);
    return new Promise((resolve) =>
      setTimeout(() => {
        this.value = record;
        resolve();
      }, 1),
    );
  }
}

const REAL_STORE = { store: {} as StorePort, packageName: 'com.thomasjbarrerasconsulting.faces' };
const real = jest.fn(() => REAL_STORE);

function fake(args: Record<string, string> = {}, cache: EntitlementCachePort = new MemoryCache()) {
  const setup = createStoreSetup({ store: { script: parseFakeStoreScript(args) }, variant: 'test' }, real, cache);
  if (!setup.controls) throw new Error('expected the fake store');
  return { setup, store: setup.store, controls: setup.controls, cache };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

function controller(setup: ReturnType<typeof fake>['setup'], sessionId = 's1') {
  const premium = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock: { now: () => Date.now(), setTimer: () => () => undefined },
    sessionId,
    expected: { productId: 'premium', packageName: setup.packageName },
  });
  premium.start();
  return premium;
}

beforeEach(() => real.mockClear());

describe('createStoreSetup (A-14)', () => {
  it('is the fake store in the test variant by default', () => {
    const setup = createStoreSetup({ variant: 'test' }, real, new MemoryCache());
    expect(setup.kind).toBe('fake');
    expect(setup.controls).not.toBeNull();
    expect(real).not.toHaveBeenCalled();
  });

  it('is the real store with store=real and in development', () => {
    const cache = new MemoryCache();
    expect(createStoreSetup({ store: { kind: 'real', script: DEFAULT_FAKE_STORE_SCRIPT }, variant: 'test' }, real, cache)).toMatchObject({ kind: 'real', store: REAL_STORE.store, controls: null, cache });
    expect(createStoreSetup({ variant: 'development' }, real, cache)).toMatchObject({ kind: 'real', packageName: REAL_STORE.packageName });
    expect(createStoreSetup({ store: { kind: 'fake', script: DEFAULT_FAKE_STORE_SCRIPT }, variant: 'development' }, real, cache).kind).toBe('fake');
  });

  it('takes the retry interval from the script (A-19)', () => {
    expect(fake({ storeRetrySeconds: '2' }).setup.retryMs).toBe(2000);
  });
});

describe('FakeStore as a StorePort (FR-031)', () => {
  it('answers queries step by step with delays, the last step repeating', async () => {
    const { store, controls } = fake({ storeOwned: 'owned', storeQuery: 'fail,delay:20,ok' });
    await expect(store.queryOwned()).resolves.toEqual({ ok: false, failure: 'network' });
    const started = Date.now();
    const second = await store.queryOwned();
    expect(Date.now() - started).toBeGreaterThanOrEqual(15);
    expect(second.ok && second.transactions[0]).toMatchObject({ productId: 'premium', state: 'purchased', acknowledged: false, evidence: { kind: 'fake', verified: true } });
    await expect(store.queryOwned()).resolves.toMatchObject({ ok: true });
    expect(controls.counters().queries).toBe(3);
  });

  it('online makes every later query succeed (US1 AC3)', async () => {
    const { store, controls } = fake({ storeQuery: 'fail' });
    await expect(store.queryOwned()).resolves.toMatchObject({ ok: false });
    controls.online();
    await expect(store.queryOwned()).resolves.toMatchObject({ ok: true });
  });

  it('answers one purchase step per tap, the last repeating', async () => {
    const { store } = fake({ storePurchase: 'canceled,declined,error,unavailable,already-owned' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'canceled' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'declined' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'network' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'unavailable' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'already-owned' });
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'already-owned' });
    await expect(store.queryOwned()).resolves.toMatchObject({ ok: true, transactions: [{ state: 'purchased', acknowledged: true }] });
  });

  it('success, pending and unverified purchases', async () => {
    const { store } = fake({ storePurchase: 'unverified,pending,success' });
    await expect(store.purchase()).resolves.toMatchObject({ kind: 'purchased', transaction: { evidence: { verified: false }, acknowledged: false } });
    await expect(store.queryOwned()).resolves.toEqual({ ok: true, transactions: [] });
    await expect(store.purchase()).resolves.toMatchObject({ kind: 'pending', transaction: { state: 'pending' } });
    await expect(store.purchase()).resolves.toMatchObject({ kind: 'purchased', transaction: { state: 'purchased', acknowledged: false } });
  });

  it.each([
    ['auto', { storeOwned: 'owned' }, { ok: true }],
    ['found', { storeOwned: 'none' }, { ok: true, transactions: [{ state: 'purchased' }] }],
    ['none', { storeOwned: 'owned' }, { ok: true, transactions: [] }],
    ['error', { storeOwned: 'owned' }, { ok: false, failure: 'network' }],
  ])('restore %s', async (restore, args, expected) => {
    await expect(fake({ ...args, storeRestore: restore }).store.restore()).resolves.toMatchObject(expected);
  });

  it('acknowledges an owned purchase once (A-25), or fails with storeAck fail', async () => {
    const { store, controls } = fake({ storeOwned: 'owned' });
    await expect(store.finish('fake-1')).resolves.toBe(true);
    expect(controls.counters().acks).toBe(1);
    await expect(store.queryOwned()).resolves.toMatchObject({ transactions: [{ acknowledged: true }] });
    await expect(fake({ storeAck: 'fail' }).store.finish('x')).resolves.toBe(false);
  });

  it('reports product availability, listsPending and family ownership', async () => {
    await expect(fake().store.loadProduct()).resolves.toEqual({ price: '$1.99', currency: 'USD' });
    await expect(fake({ storeProduct: 'unavailable' }).store.loadProduct()).resolves.toBeNull();
    expect(fake().store.capabilities.listsPending).toBe(true);
    await expect(fake({ storeOwned: 'family' }).store.queryOwned()).resolves.toMatchObject({ transactions: [{ ownership: 'family', acknowledged: false }] });
  });

  it('the controls fire pending-completes, pending-declined and revoke', () => {
    const { store, controls } = fake({ storeOwned: 'pending' });
    const updates: StoreUpdate[] = [];
    store.onUpdate((update) => updates.push(update));
    controls.pendingCompletes();
    controls.revoke();
    controls.pendingDeclined();
    expect(updates).toEqual([
      expect.objectContaining({ kind: 'transaction', transaction: expect.objectContaining({ state: 'purchased', acknowledged: false }) as unknown }),
      expect.objectContaining({ kind: 'transaction', transaction: expect.objectContaining({ state: 'revoked' }) as unknown }),
      { kind: 'pending-ended', reason: 'declined' },
    ]);
  });

  it('counters notify subscribers', async () => {
    const { store, controls } = fake();
    const listener = jest.fn();
    const unsubscribe = controls.subscribe(listener);
    await store.queryOwned();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
});

describe('the entitlement shorthand (A-15: the 003 test-entitlement cases)', () => {
  it.each(['free', 'pending', 'premium'] as const)('%s: the controller starts at %s and premiumEntitlements follows', async (status) => {
    const cache = new MemoryCache();
    cache.value = { version: 1, status: 'premium', source: 'purchase', lastConfirmedAt: null, pendingSince: null, notOwnedSessions: 0, lastNotOwnedSession: null, ackDue: false };
    const { setup } = fake({ entitlement: status }, cache);
    const premium = controller(setup);
    expect(premium.get()).toBe(status);
    expect(premiumEntitlements(premium, CATALOGUE).isLocked('ancestry')).toBe(status !== 'premium');
    await settle();
    expect(premium.get()).toBe(status);
    expect(setup.controls?.cacheStatus()).toBe(status === 'free' ? 'none' : status);
  });
});

describe('integration through PremiumController and the cache (US7, FR-008, FR-024, FR-033)', () => {
  it('owned → premium → revoke → free, cache free, locked again', async () => {
    const { setup, controls } = fake({ storeOwned: 'owned' });
    const premium = controller(setup);
    await settle();
    expect(premium.get()).toBe('premium');
    expect(controls.counters().acks).toBe(1);
    controls.revoke();
    await settle();
    expect(premium.get()).toBe('free');
    expect(controls.cacheStatus()).toBe('free');
    expect(premiumEntitlements(premium, CATALOGUE).isLocked('ancestry')).toBe(true);
  });

  it('family → premium with source family (FR-024)', async () => {
    const { setup } = fake({ storeOwned: 'family' });
    const premium = controller(setup);
    await settle();
    expect(premium.state.record).toMatchObject({ status: 'premium', source: 'family' });
  });

  it('reset → free and the cache deleted, without a real store (FR-033)', async () => {
    const { setup, controls } = fake({ storeOwned: 'owned' });
    const premium = controller(setup);
    await settle();
    expect(controls.cacheStatus()).toBe('premium');
    controls.reset();
    await settle();
    expect(premium.get()).toBe('free');
    expect(controls.cacheStatus()).toBe('none');
    expect(real).not.toHaveBeenCalled();
  });

  it('two launches with not-owned answers → free on the second; one → still premium (FR-008)', async () => {
    const cache = new MemoryCache();
    const first = controller(fake({ entitlement: 'premium', storeOwned: 'none' }, cache).setup, 'launch-1');
    await settle();
    expect(first.get()).toBe('premium');
    first.dispose();
    const second = controller(fake({ storeOwned: 'none' }, cache).setup, 'launch-2');
    expect(second.get()).toBe('premium');
    await settle();
    expect(second.get()).toBe('free');
  });
});

// tasks T080: the same paths through the file cache (an in-memory file system).
describe('integration through PremiumController and FileEntitlementCache (US7, FR-033)', () => {
  const files = new Map<string, string>();
  class MemFile {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    get exists() {
      return files.has(this.name);
    }
    create() {
      files.set(this.name, '');
    }
    delete() {
      files.delete(this.name);
    }
    textSync() {
      const text = files.get(this.name);
      if (text === undefined) throw new Error('missing');
      return text;
    }
    write(content: string) {
      files.set(this.name, content);
      return Promise.resolve();
    }
    move(target: MemFile) {
      files.set(target.name, files.get(this.name) ?? '');
      files.delete(this.name);
      this.name = target.name;
      return Promise.resolve();
    }
  }
  const fileCache = () => new FileEntitlementCache((name) => new MemFile(name) as unknown as File);
  const stored = () => (files.has(ENTITLEMENT_FILE_NAME) ? (JSON.parse(files.get(ENTITLEMENT_FILE_NAME) ?? '{}') as { status: string; source: string | null }) : null);
  beforeEach(() => files.clear());

  it('owned → premium on file → revoke → free on file → reset deletes the file', async () => {
    const { setup, controls } = fake({ storeOwned: 'owned' }, fileCache());
    const premium = controller(setup);
    await settle();
    expect(premium.get()).toBe('premium');
    expect(stored()).toMatchObject({ status: 'premium', source: 'purchase' });
    controls.revoke();
    await settle();
    expect(premium.get()).toBe('free');
    expect(stored()?.status).toBe('free');
    expect(controls.cacheStatus()).toBe('free');
    controls.reset();
    await settle();
    expect(stored()).toBeNull();
    expect(controls.cacheStatus()).toBe('none');
  });

  it('family → premium with source family on file (FR-024)', async () => {
    const { setup } = fake({ storeOwned: 'family' }, fileCache());
    controller(setup);
    await settle();
    expect(stored()).toMatchObject({ status: 'premium', source: 'family' });
  });

  it('a premium file survives a relaunch with the store unreachable (FR-006)', async () => {
    const first = controller(fake({ storeOwned: 'owned' }, fileCache()).setup, 'launch-1');
    await settle();
    first.dispose();
    const second = controller(fake({ storeQuery: 'fail' }, fileCache()).setup, 'launch-2');
    expect(second.get()).toBe('premium');
    await settle();
    expect(second.get()).toBe('premium');
  });
});

describe('release guard (FR-032)', () => {
  it('carries the marker', () => {
    expect(FAKE_STORE_KIND).toBe('FACEBREAK_FAKE_STORE');
    expect(readFileSync(join(__dirname, 'fake-store.ts'), 'utf8')).toContain("'FACEBREAK_FAKE_STORE'");
  });

  it('the default script is the contract default', () => {
    const script: FakeStoreScript = parseFakeStoreScript({});
    expect(script).toEqual(DEFAULT_FAKE_STORE_SCRIPT);
  });
});
