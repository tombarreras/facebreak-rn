import { describe, expect, it } from '@jest/globals';

import { premiumEntitlements } from '../classifiers/entitlements.ts';
import { CATALOGUE } from '../classifiers/catalogue.ts';
import type { PremiumClock } from './controller.ts';
import { PremiumController } from './controller.ts';
import type { EntitlementCachePort, EntitlementRecord } from './record.ts';
import type { ProductDetails, PurchaseResult, QueryResult, StorePort, StoreUpdate } from './store-port.ts';
import { EXPECTED, fakeTx } from './test-data.ts';

const PREMIUM: EntitlementRecord = { version: 1, status: 'premium', source: 'purchase', lastConfirmedAt: null, pendingSince: null, notOwnedSessions: 0, lastNotOwnedSession: null, ackDue: false };

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

class ManualClock implements PremiumClock {
  nowMs = 1_000;
  timers: { atMs: number; fire: () => void; cancelled: boolean }[] = [];
  now(): number {
    return this.nowMs;
  }
  setTimer(atMs: number, fire: () => void): () => void {
    const timer = { atMs, fire, cancelled: false };
    this.timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  }
  get active() {
    return this.timers.filter((t) => !t.cancelled);
  }
  advance(ms: number): void {
    this.nowMs += ms;
    for (const timer of this.active.filter((t) => t.atMs <= this.nowMs)) {
      timer.cancelled = true;
      timer.fire();
    }
  }
}

class MemoryStore implements StorePort {
  capabilities = { listsPending: true };
  query: QueryResult = { ok: true, transactions: [] };
  product: ProductDetails | null = { price: '$1.99', currency: 'USD' };
  purchaseResult: PurchaseResult = { kind: 'purchased', transaction: fakeTx({ acknowledged: false }) };
  finishResult = true;
  calls: string[] = [];
  listeners = new Set<(update: StoreUpdate) => void>();
  throwOn: string | null = null;

  private record(name: string): void {
    this.calls.push(name);
    if (this.throwOn === name) throw new Error(`${name} failed`);
  }
  queryOwned(): Promise<QueryResult> {
    this.record('query');
    return Promise.resolve(this.query);
  }
  loadProduct(): Promise<ProductDetails | null> {
    this.record('product');
    return Promise.resolve(this.product);
  }
  purchase(): Promise<PurchaseResult> {
    this.record('purchase');
    return Promise.resolve(this.purchaseResult);
  }
  restore(): Promise<QueryResult> {
    this.record('restore');
    return Promise.resolve(this.query);
  }
  finish(token: string): Promise<boolean> {
    this.record(`finish:${token}`);
    return Promise.resolve(this.finishResult);
  }
  onUpdate(listener: (update: StoreUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(update: StoreUpdate): void {
    for (const listener of this.listeners) listener(update);
  }
}

class MemoryCache implements EntitlementCachePort {
  value: EntitlementRecord | null;
  writes: (EntitlementRecord | null)[] = [];
  log: string[];
  reject = false;
  resolveWrite: (() => void) | null = null;
  hold = false;
  constructor(value: EntitlementRecord | null, log: string[]) {
    this.value = value;
    this.log = log;
  }
  read(): EntitlementRecord | null {
    return this.value;
  }
  write(record: EntitlementRecord | null): Promise<void> {
    this.writes.push(record);
    this.log.push('write');
    if (this.hold) return new Promise((resolve) => (this.resolveWrite = resolve));
    this.value = record;
    return this.reject ? Promise.reject(new Error('disk full')) : Promise.resolve();
  }
}

function setup(record: EntitlementRecord | null = null) {
  const store = new MemoryStore();
  const cache = new MemoryCache(record, store.calls);
  const clock = new ManualClock();
  const controller = new PremiumController({ store, cache, clock, sessionId: 's1', retryMs: 60_000, expected: EXPECTED });
  return { store, cache, clock, controller };
}

describe('PremiumController', () => {
  it('reads the cache synchronously: get() is the cached status before start() (SC-002)', () => {
    const { controller, store } = setup(PREMIUM);
    expect(controller.get()).toBe('premium');
    expect(store.calls).toEqual([]);
  });

  it('start() queries once and loads the product; it is idempotent', async () => {
    const { controller, store } = setup();
    controller.start();
    controller.start();
    await flush();
    expect(store.calls).toEqual(['query', 'product']);
    expect(controller.state.answered).toBe(true);
  });

  it('an owned answer makes premium, writes, then acknowledges after the write settles (A-11)', async () => {
    const { controller, store, cache } = setup();
    store.query = { ok: true, transactions: [fakeTx({ acknowledged: false, token: 'old' })] };
    cache.hold = true;
    controller.start();
    await flush();
    expect(controller.get()).toBe('premium');
    expect(store.calls).not.toContain('finish:old');
    cache.resolveWrite?.();
    await flush();
    expect(store.calls.indexOf('write')).toBeLessThan(store.calls.indexOf('finish:old'));
  });

  it('acknowledges even when the write rejects (A-11)', async () => {
    const { controller, store, cache } = setup();
    store.query = { ok: true, transactions: [fakeTx({ acknowledged: false, token: 'old' })] };
    cache.reject = true;
    controller.start();
    await flush();
    expect(store.calls).toContain('finish:old');
  });

  it('sets timers only in the foreground and cancels them in the background', async () => {
    const { controller, store, clock } = setup();
    store.query = { ok: false, failure: 'network' };
    controller.start();
    await flush();
    expect(clock.active.map((t) => t.atMs)).toEqual([61_000]);
    controller.background();
    expect(clock.active).toEqual([]);
    controller.foreground();
    await flush();
    expect(clock.active).toHaveLength(1);
    store.query = { ok: true, transactions: [fakeTx()] };
    clock.advance(60_000);
    await flush();
    expect(controller.get()).toBe('premium');
    expect(clock.active).toEqual([]);
  });

  it('feeds store updates back as events', async () => {
    const { controller, store } = setup();
    controller.start();
    await flush();
    store.emit({ kind: 'transaction', transaction: fakeTx() });
    expect(controller.get()).toBe('premium');
  });

  it('a throwing port never throws to callers', async () => {
    const { controller, store } = setup();
    store.throwOn = 'query';
    expect(() => controller.start()).not.toThrow();
    await flush();
    expect(controller.state.lastQueryFailed).toBe(true);
    store.throwOn = 'purchase';
    expect(() => controller.purchase()).not.toThrow();
    await flush();
    expect(controller.state.message?.id).toBe('error');
  });

  it('subscribe fires on change', async () => {
    const { controller } = setup();
    let calls = 0;
    const unsubscribe = controller.subscribe(() => (calls += 1));
    controller.start();
    await flush();
    expect(calls).toBeGreaterThan(0);
    unsubscribe();
    const before = calls;
    controller.openScreen();
    expect(calls).toBe(before);
  });

  it('closeScreen() returns the requested classifier after a purchase (FR-028)', async () => {
    const { controller } = setup();
    controller.start();
    await flush();
    controller.openScreen('character-flaws');
    await flush();
    controller.purchase();
    await flush();
    expect(controller.get()).toBe('premium');
    expect(controller.closeScreen()).toBe('character-flaws');
    controller.openScreen('ancestry');
    expect(controller.closeScreen()).toBeNull();
  });

  it('consumeNotice() returns each notice once; onLost fires once per downgrade', async () => {
    const { controller, store } = setup(PREMIUM);
    let lost = 0;
    controller.onLost(() => (lost += 1));
    store.query = { ok: true, transactions: [fakeTx()] };
    controller.start();
    await flush();
    store.emit({ kind: 'transaction', transaction: fakeTx({ state: 'revoked' }) });
    store.emit({ kind: 'transaction', transaction: fakeTx({ state: 'revoked' }) });
    expect(lost).toBe(1);
    expect(controller.consumeNotice()).toEqual({ kind: 'lost', switched: false });
    expect(controller.consumeNotice()).toBeNull();
  });

  it('is the EntitlementStatusSource: Ancestry and Character Flaws unlock only when premium (FR-002, FR-005)', async () => {
    const { controller, store } = setup();
    const entitlements = premiumEntitlements(controller, CATALOGUE);
    expect(entitlements.isLocked('ancestry')).toBe(true);
    expect(entitlements.isLocked('character-flaws')).toBe(true);
    expect(entitlements.isLocked('age')).toBe(false);
    let changed = 0;
    entitlements.subscribe(() => (changed += 1));
    store.query = { ok: true, transactions: [fakeTx({ state: 'pending' })] };
    controller.start();
    await flush();
    expect(controller.get()).toBe('pending');
    expect(entitlements.isLocked('ancestry')).toBe(true);
    store.emit({ kind: 'transaction', transaction: fakeTx() });
    expect(entitlements.isLocked('ancestry')).toBe(false);
    expect(entitlements.isLocked('character-flaws')).toBe(false);
    expect(changed).toBeGreaterThan(0);
  });

  it('dispose() removes the store listener and timers', async () => {
    const { controller, store, clock } = setup();
    store.query = { ok: false, failure: 'network' };
    controller.start();
    await flush();
    controller.dispose();
    expect(store.listeners.size).toBe(0);
    expect(clock.active).toEqual([]);
    store.emit({ kind: 'transaction', transaction: fakeTx() });
    expect(controller.get()).toBe('free');
  });
});
