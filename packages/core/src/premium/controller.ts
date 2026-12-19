// The premium controller (006 contracts/premium-core.md § PremiumController; research §7). Owns the
// reducer state, runs its effects against the store, cache and clock ports, and feeds every result
// back as an event. It implements 003's EntitlementStatusSource, so premiumEntitlements(controller,
// CATALOGUE) unlocks the premium classifiers exactly while the status is premium (FR-002, FR-005).
import type { EntitlementStatus, EntitlementStatusSource } from '../classifiers/entitlements.ts';
import { QUERY_RETRY_MS } from './constants.ts';
import type { EntitlementCachePort, EntitlementRecord } from './record.ts';
import type { EntitlementEffect, EntitlementEvent, EntitlementState, MainNotice, QueryReason, ReducerContext } from './reducer.ts';
import { entitlementReducer, initialEntitlementState } from './reducer.ts';
import type { ProductDetails, PurchaseResult, QueryResult, StorePort } from './store-port.ts';
import type { ExpectedPurchase } from './verify.ts';

export interface PremiumClock {
  now(): number;
  /** Calls `fire` at `atMs`; returns the cancel function. */
  setTimer(atMs: number, fire: () => void): () => void;
}

export interface PremiumControllerDeps {
  readonly store: StorePort;
  /** read() is synchronous (A-10); write() is async. */
  readonly cache: EntitlementCachePort;
  readonly clock: PremiumClock;
  /** New per process launch (A1). */
  readonly sessionId: string;
  readonly retryMs?: number;
  readonly expected: ExpectedPurchase;
}

const FAILED_QUERY: QueryResult = { ok: false, failure: 'unknown' };
const FAILED_PURCHASE: PurchaseResult = { kind: 'failed', failure: 'unknown' };

/** Calls a port method; a throw or rejection becomes `fallback` (the port never throws to callers). */
function safely<T>(call: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return Promise.resolve(call()).catch(() => fallback);
  } catch {
    return Promise.resolve(fallback);
  }
}

function readCache(cache: EntitlementCachePort): EntitlementRecord | null {
  try {
    return cache.read();
  } catch {
    return null;
  }
}

export class PremiumController implements EntitlementStatusSource {
  private readonly deps: PremiumControllerDeps;
  private current: EntitlementState;
  private readonly listeners = new Set<() => void>();
  private readonly lostListeners = new Set<() => void>();
  private persistChain: Promise<void> = Promise.resolve();
  private cancelTimer: (() => void) | null = null;
  private unsubscribeStore: (() => void) | null = null;
  private returned: string | null = null;
  private disposed = false;

  constructor(deps: PremiumControllerDeps) {
    this.deps = deps;
    // FR-006, SC-002: the cached status is known before the first frame.
    this.current = initialEntitlementState(readCache(deps.cache), { nowMs: deps.clock.now() });
  }

  get state(): EntitlementState {
    return this.current;
  }

  readonly get = (): EntitlementStatus => this.current.status;

  readonly getState = (): EntitlementState => this.current;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Premium → free (AppServices → selection.entitlementLost(), research §9). */
  onLost(listener: () => void): () => void {
    this.lostListeners.add(listener);
    return () => {
      this.lostListeners.delete(listener);
    };
  }

  /** The launch query (FR-011, FR-013); idempotent. */
  start(): void {
    if (this.disposed || this.current.started) return;
    this.unsubscribeStore = this.deps.store.onUpdate((update) => this.dispatch({ type: 'store-update', update }));
    this.dispatch({ type: 'started' });
  }

  foreground(): void {
    this.dispatch({ type: 'foreground' });
  }

  background(): void {
    this.dispatch({ type: 'background' });
  }

  openScreen(requestedClassifier?: string): void {
    this.dispatch({ type: 'screen-opened', requestedClassifier: requestedClassifier ?? null });
  }

  /** The classifier to select (FR-028), or null. */
  closeScreen(): string | null {
    this.returned = null;
    this.dispatch({ type: 'screen-closed' });
    const id = this.returned;
    this.returned = null;
    return id;
  }

  purchase(): void {
    this.dispatch({ type: 'purchase-tapped' });
  }

  restore(): void {
    this.dispatch({ type: 'restore-tapped' });
  }

  /** The oldest camera-screen notice, once (A-17). */
  consumeNotice(): MainNotice | null {
    const notice = this.current.notices[0] ?? null;
    if (notice) this.dispatch({ type: 'notice-consumed' });
    return notice;
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.listeners.clear();
    this.lostListeners.clear();
  }

  private context(): ReducerContext {
    return {
      sessionId: this.deps.sessionId,
      nowMs: this.deps.clock.now(),
      retryMs: this.deps.retryMs ?? QUERY_RETRY_MS,
      listsPending: this.deps.store.capabilities.listsPending,
      expected: this.deps.expected,
    };
  }

  private dispatch(event: EntitlementEvent): void {
    if (this.disposed) return;
    const before = this.current;
    const { state, effects } = entitlementReducer(before, event, this.context());
    this.current = state;
    for (const effect of effects) this.run(effect);
    if (state !== before) for (const listener of [...this.listeners]) listener();
  }

  private query(reason: QueryReason, call: () => Promise<QueryResult>): void {
    void safely(call, FAILED_QUERY).then((result) => this.dispatch({ type: 'query-finished', reason, result }));
  }

  private run(effect: EntitlementEffect): void {
    const store = this.deps.store;
    switch (effect.type) {
      case 'query':
        this.query(effect.reason, () => store.queryOwned());
        return;
      case 'restore':
        this.query('restore', () => store.restore());
        return;
      case 'load-product':
        void safely<ProductDetails | null>(() => store.loadProduct(), null).then((product) => this.dispatch({ type: 'product-loaded', product }));
        return;
      case 'purchase':
        void safely(() => store.purchase(), FAILED_PURCHASE).then((result) => this.dispatch({ type: 'purchase-finished', result }));
        return;
      case 'persist': {
        // Writes run in order; a failed write still lets the acknowledgement go ahead (A-11).
        const record = effect.record;
        this.persistChain = this.persistChain
          .then(() => safely(() => this.deps.cache.write(record), undefined))
          .then(() => this.dispatch({ type: 'persisted' }));
        return;
      }
      case 'finish': {
        const token = effect.token;
        // FR-017: only after the preceding write settled.
        void this.persistChain
          .then(() => safely(() => store.finish(token), false))
          .then((ok) => this.dispatch({ type: 'finished', token, ok }));
        return;
      }
      case 'schedule':
        this.cancelTimer?.();
        this.cancelTimer = null;
        if (effect.atMs !== null) this.cancelTimer = this.deps.clock.setTimer(effect.atMs, () => this.dispatch({ type: 'timer' }));
        return;
      case 'lost':
        for (const listener of [...this.lostListeners]) listener();
        return;
      case 'gained':
        return;
      case 'return-classifier':
        this.returned = effect.id;
        return;
    }
  }
}
