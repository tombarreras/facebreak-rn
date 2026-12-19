// The test-only fake store (006 contracts/test-launch.md § Test-only surfaces; research §10, A-14,
// A-15, A-25; FR-031 to FR-033). It implements the core's StorePort from a launch-argument script,
// so every purchase outcome, pending purchase, refund and restore can be driven on both platforms
// without real billing. Production builds replace this module with src/testing-stub/fake-store.ts,
// which always returns the real store and has no controls and no reset path (FR-032).
import type {
  AppVariant,
  EntitlementCachePort,
  EntitlementRecord,
  EntitlementStatus,
  FakeOwnership,
  FakeStoreScript,
  ProductDetails,
  PurchaseResult,
  QueryResult,
  StorePort,
  StoreTransaction,
  StoreUpdate,
} from '@facebreak/core';
import { DEFAULT_FAKE_STORE_SCRIPT, ENTITLEMENT_RECORD_VERSION, PREMIUM_PRODUCT_ID } from '@facebreak/core';

import type { StoreLaunchOptions } from '../adapters/launch-args';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const FAKE_STORE_KIND = 'FACEBREAK_FAKE_STORE';

/** The package name the fake store reports (the test application ID). */
const FAKE_STORE_PACKAGE = 'com.thomasjbarrerasconsulting.faces.test';

export type StoreKind = 'fake' | 'real' | 'real-store-stub';
export type CacheStatus = 'none' | EntitlementStatus;

export interface RealStoreSetup {
  readonly store: StorePort;
  readonly packageName: string;
}

/** The hidden test controls and diagnostics (contracts/test-launch.md § Hidden controls). */
export interface FakeStoreControls {
  readonly pendingCompletes: () => void;
  readonly pendingDeclined: () => void;
  readonly revoke: () => void;
  readonly online: () => void;
  /** FR-033 "reset to free": ownership none, cache deleted, controller back to free. Fake only. */
  readonly reset: () => void;
  /** Successful acknowledgements and answered owned queries. */
  readonly counters: () => { readonly acks: number; readonly queries: number };
  readonly cacheStatus: () => CacheStatus;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface StoreSetup {
  readonly kind: StoreKind;
  readonly store: StorePort;
  readonly packageName: string;
  /** The cache to give the controller: seeded by the `entitlement` shorthand before the first read. */
  readonly cache: EntitlementCachePort;
  /** `storeRetrySeconds` (A-19); undefined → the core's 60 s. */
  readonly retryMs?: number;
  readonly controls: FakeStoreControls | null;
}

export interface StoreSetupOptions {
  readonly store?: StoreLaunchOptions;
  readonly variant: AppVariant;
}

const wait = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/** A StorePort answering from the script; the controls fire the later events. */
class FakeStore implements StorePort {
  readonly capabilities = { listsPending: true };
  private readonly script: FakeStoreScript;
  private ownership: FakeOwnership;
  /** A-25: a scripted owned or family purchase starts unacknowledged. */
  private acknowledged = false;
  private token = 1;
  private queryIndex = 0;
  private purchaseIndex = 0;
  private isOnline = false;
  private acks = 0;
  private queries = 0;
  private readonly listeners = new Set<(update: StoreUpdate) => void>();
  private readonly counterListeners = new Set<() => void>();

  constructor(script: FakeStoreScript = DEFAULT_FAKE_STORE_SCRIPT) {
    this.script = script;
    this.ownership = script.ownership;
  }

  private transaction(state: StoreTransaction['state'], verified = true): StoreTransaction {
    return {
      productId: PREMIUM_PRODUCT_ID,
      state,
      token: `fake-${this.token}`,
      acknowledged: state === 'purchased' ? this.acknowledged : false,
      ownership: this.ownership === 'family' ? 'family' : 'purchased',
      evidence: { kind: 'fake', verified },
    };
  }

  private owned(): StoreTransaction[] {
    switch (this.ownership) {
      case 'owned':
      case 'family':
        return [this.transaction('purchased')];
      case 'pending':
        return [this.transaction('pending')];
      default:
        return [];
    }
  }

  private changed(): void {
    for (const listener of [...this.counterListeners]) listener();
  }

  private emit(update: StoreUpdate): void {
    for (const listener of [...this.listeners]) listener(update);
  }

  private own(ownership: FakeOwnership, acknowledged: boolean): void {
    if (ownership !== this.ownership) this.token += 1;
    this.ownership = ownership;
    this.acknowledged = acknowledged;
  }

  async queryOwned(): Promise<QueryResult> {
    const steps = this.script.queries;
    const step = steps[Math.min(this.queryIndex, steps.length - 1)] ?? { result: 'ok', delayMs: 0 };
    this.queryIndex += 1;
    await wait(step.delayMs);
    this.queries += 1;
    this.changed();
    if (step.result === 'fail' && !this.isOnline) return { ok: false, failure: 'network' };
    return { ok: true, transactions: this.owned() };
  }

  loadProduct(): Promise<ProductDetails | null> {
    return Promise.resolve(this.script.product);
  }

  purchase(): Promise<PurchaseResult> {
    const steps = this.script.purchases;
    const step = steps[Math.min(this.purchaseIndex, steps.length - 1)] ?? 'success';
    this.purchaseIndex += 1;
    switch (step) {
      case 'success':
        this.own('owned', false);
        return Promise.resolve({ kind: 'purchased', transaction: this.transaction('purchased') });
      case 'pending':
        this.own('pending', false);
        return Promise.resolve({ kind: 'pending', transaction: this.transaction('pending') });
      case 'unverified':
        return Promise.resolve({ kind: 'purchased', transaction: { ...this.transaction('purchased', false), acknowledged: false } });
      case 'already-owned':
        // The store already has the purchase (acknowledged long ago); the core confirms it by a query (A-20).
        this.own('owned', true);
        return Promise.resolve({ kind: 'failed', failure: 'already-owned' });
      case 'error':
        return Promise.resolve({ kind: 'failed', failure: 'network' });
      default:
        return Promise.resolve({ kind: 'failed', failure: step });
    }
  }

  restore(): Promise<QueryResult> {
    switch (this.script.restore) {
      case 'found':
        if (this.ownership !== 'owned' && this.ownership !== 'family') this.own('owned', true);
        return Promise.resolve({ ok: true, transactions: this.owned() });
      case 'none':
        return Promise.resolve({ ok: true, transactions: [] });
      case 'error':
        return Promise.resolve({ ok: false, failure: 'network' });
      default:
        return this.queryOwned();
    }
  }

  finish(_token: string): Promise<boolean> {
    if (this.script.acks === 'fail') return Promise.resolve(false);
    this.acknowledged = true;
    this.acks += 1;
    this.changed();
    return Promise.resolve(true);
  }

  onUpdate(listener: (update: StoreUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Test controls (not part of StorePort).

  pendingCompletes(): void {
    this.own('owned', false);
    this.emit({ kind: 'transaction', transaction: this.transaction('purchased') });
  }

  pendingDeclined(): void {
    this.own('none', false);
    this.emit({ kind: 'pending-ended', reason: 'declined' });
  }

  revoke(): void {
    const family = this.ownership === 'family';
    this.own('none', false);
    this.emit({ kind: 'transaction', transaction: { ...this.transaction('revoked'), ownership: family ? 'family' : 'purchased' } });
  }

  online(): void {
    this.isOnline = true;
  }

  counters(): { readonly acks: number; readonly queries: number } {
    return { acks: this.acks, queries: this.queries };
  }

  subscribeCounters(listener: () => void): () => void {
    this.counterListeners.add(listener);
    return () => {
      this.counterListeners.delete(listener);
    };
  }
}

function seedRecord(status: EntitlementStatus, nowMs: number): EntitlementRecord | null {
  if (status === 'free') return null;
  const now = new Date(nowMs).toISOString();
  return {
    version: ENTITLEMENT_RECORD_VERSION,
    status,
    source: status === 'premium' ? 'purchase' : null,
    lastConfirmedAt: now,
    pendingSince: status === 'pending' ? now : null,
    notOwnedSessions: 0,
    lastNotOwnedSession: null,
    ackDue: false,
  };
}

/** The cache the controller is given in test builds: the shorthand's seed and the reset window. */
interface TestCache extends EntitlementCachePort {
  /** FR-033: delete the file now, and turn the controller's writes of the next moment into deletes. */
  clear(): void;
}

/** How long after a reset the controller's own write (of the revocation) is turned into a delete. */
const RESET_WINDOW_MS = 1000;

/**
 * A-15: the `entitlement` shorthand writes the cache to match before the controller's first read.
 * The returned cache reads the seed until that write has landed, so the first frame already has it.
 */
function testCache(cache: EntitlementCachePort, seed: EntitlementStatus | null, nowMs: number): TestCache {
  const record = seed === null ? null : seedRecord(seed, nowMs);
  let seeding = seed !== null;
  if (seed !== null) {
    void cache
      .write(record)
      .catch(() => undefined)
      .then(() => {
        seeding = false;
      });
  }
  let clearing: ReturnType<typeof setTimeout> | null = null;
  return {
    read: () => (seeding ? record : cache.read()),
    write: (next) => {
      seeding = false;
      return cache.write(clearing !== null ? null : next);
    },
    clear() {
      seeding = false;
      if (clearing !== null) clearTimeout(clearing);
      clearing = setTimeout(() => {
        clearing = null;
      }, RESET_WINDOW_MS);
      void cache.write(null).catch(() => undefined);
    },
  };
}

/** Which store this build uses (A-14): fake by default in test builds, real in development. */
export function createStoreSetup(options: StoreSetupOptions, real: () => RealStoreSetup, cache: EntitlementCachePort, nowMs: () => number = Date.now): StoreSetup {
  const kind = options.store?.kind ?? (options.variant === 'test' ? 'fake' : 'real');
  if (kind === 'real' || options.variant === 'production') {
    const realStore = real();
    return { kind: 'real', store: realStore.store, packageName: realStore.packageName, cache, controls: null };
  }
  const script = options.store?.script ?? DEFAULT_FAKE_STORE_SCRIPT;
  const store = new FakeStore(script);
  const storeCache = testCache(cache, script.cacheSeed, nowMs());
  const controls: FakeStoreControls = {
    pendingCompletes: () => store.pendingCompletes(),
    pendingDeclined: () => store.pendingDeclined(),
    revoke: () => store.revoke(),
    online: () => store.online(),
    reset: () => {
      // The file goes, and the controller hears a revocation (back to free) whose write is a delete too.
      storeCache.clear();
      store.revoke();
    },
    counters: () => store.counters(),
    cacheStatus: () => storeCache.read()?.status ?? 'none',
    subscribe: (listener) => store.subscribeCounters(listener),
  };
  return { kind: 'fake', store, packageName: FAKE_STORE_PACKAGE, cache: storeCache, retryMs: script.retryMs, controls };
}
