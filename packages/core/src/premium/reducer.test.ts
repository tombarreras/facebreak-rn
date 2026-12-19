// FR-034: one describe per entitlement rule (contracts/premium-core.md § entitlementReducer).
import { describe, expect, it } from '@jest/globals';

import type { EntitlementRecord } from './record.ts';
import type { EntitlementEffect, EntitlementEvent, EntitlementState, ReducerContext } from './reducer.ts';
import { entitlementReducer, initialEntitlementState } from './reducer.ts';
import type { PurchaseResult, QueryResult, StoreTransaction } from './store-port.ts';
import { EXPECTED, fakeTx } from './test-data.ts';

const T0 = Date.parse('2026-12-19T10:00:00.000Z');
const RETRY = 60_000;
const HOUR = 3_600_000;

function ctx(overrides: Partial<ReducerContext> = {}): ReducerContext {
  return { sessionId: 'A', nowMs: T0, retryMs: RETRY, listsPending: true, expected: EXPECTED, ...overrides };
}

function record(fields: Partial<EntitlementRecord> = {}): EntitlementRecord {
  return { version: 1, status: 'premium', source: 'purchase', lastConfirmedAt: null, pendingSince: null, notOwnedSessions: 0, lastNotOwnedSession: null, ackDue: false, ...fields };
}

const ok = (...transactions: StoreTransaction[]): QueryResult => ({ ok: true, transactions });
const FAILED: QueryResult = { ok: false, failure: 'network' };
const PRODUCT = { price: '$1.99', currency: 'USD' };

/** Applies events in order; returns the final state and every effect of the last event. */
function run(state: EntitlementState, events: readonly EntitlementEvent[], c: ReducerContext = ctx()): { state: EntitlementState; effects: readonly EntitlementEffect[] } {
  let current = state;
  let effects: readonly EntitlementEffect[] = [];
  for (const event of events) {
    const next = entitlementReducer(current, event, c);
    current = next.state;
    effects = next.effects;
  }
  return { state: current, effects };
}

/** A started state with the launch query and product load answered. */
function settled(rec: EntitlementRecord | null, result: QueryResult = ok(), c: ReducerContext = ctx()): EntitlementState {
  return run(initialEntitlementState(rec, c), [{ type: 'started' }, { type: 'product-loaded', product: PRODUCT }, { type: 'query-finished', reason: 'launch', result }], c).state;
}

const query = (result: QueryResult, reason: 'launch' | 'resume' | 'screen' | 'retry' = 'resume'): EntitlementEvent => ({ type: 'query-finished', reason, result });
const types = (effects: readonly EntitlementEffect[]) => effects.map((e) => e.type);
const persisted = (effects: readonly EntitlementEffect[]) => effects.find((e): e is Extract<EntitlementEffect, { type: 'persist' }> => e.type === 'persist')?.record;

describe('FR-006: initial state from the cached record', () => {
  it.each([
    ['none', null, 'free'],
    ['premium', record(), 'premium'],
    ['pending', record({ status: 'pending', source: null }), 'pending'],
    ['free', record({ status: 'free', source: null }), 'free'],
  ] as const)('%s → %s before any event', (_name, rec, status) => {
    const state = initialEntitlementState(rec, ctx());
    expect(state.status).toBe(status);
    expect(state.answered).toBe(false);
    expect(state.record).toBe(rec);
  });
});

describe('FR-007: a failed query never changes the status', () => {
  it.each([
    ['none', null],
    ['free', record({ status: 'free', source: null })],
    ['pending', record({ status: 'pending', source: null, pendingSince: new Date(T0).toISOString() })],
    ['premium', record()],
  ] as const)('from %s: unchanged and retried in retryMs', (_name, rec) => {
    const start = run(initialEntitlementState(rec, ctx()), [{ type: 'started' }]).state;
    const { state, effects } = run(start, [query(FAILED, 'launch')]);
    expect(state.status).toBe(rec?.status ?? 'free');
    expect(state.answered).toBe(true);
    expect(effects).toContainEqual({ type: 'schedule', atMs: T0 + RETRY });
    expect(types(effects)).not.toContain('persist');
  });
});

describe('FR-008: two launches in a row with a not-owned answer remove premium', () => {
  it('session A not-owned → premium with count 1', () => {
    const { state, effects } = run(settled(record(), ok(fakeTx())), [query(ok())]);
    expect(state.status).toBe('premium');
    expect(persisted(effects)).toMatchObject({ notOwnedSessions: 1, lastNotOwnedSession: 'A' });
  });

  it('a second not-owned answer in session A does not count again (A1)', () => {
    const once = run(settled(record(), ok(fakeTx())), [query(ok())]).state;
    const { state, effects } = run(once, [query(ok())]);
    expect(state.record).toMatchObject({ status: 'premium', notOwnedSessions: 1 });
    expect(types(effects)).not.toContain('persist');
  });

  it('a not-owned answer in session B → free, lost', () => {
    const rec = record({ notOwnedSessions: 1, lastNotOwnedSession: 'A' });
    const b = ctx({ sessionId: 'B' });
    const { state, effects } = run(initialEntitlementState(rec, b), [{ type: 'started' }, query(ok(), 'launch')], b);
    expect(state.status).toBe('free');
    expect(types(effects)).toContain('lost');
    expect(persisted(effects)).toMatchObject({ status: 'free', notOwnedSessions: 0, lastNotOwnedSession: null });
    expect(state.notices).toEqual([{ kind: 'lost', switched: false }]);
  });

  it('A not-owned, B owned, C not-owned → still premium (an owned answer resets the streak)', () => {
    let rec: EntitlementRecord | null = record();
    for (const [session, result] of [
      ['A', ok()],
      ['B', ok(fakeTx())],
      ['C', ok()],
    ] as const) {
      const c = ctx({ sessionId: session });
      rec = run(initialEntitlementState(rec, c), [{ type: 'started' }, query(result, 'launch')], c).state.record;
    }
    expect(rec).toMatchObject({ status: 'premium', notOwnedSessions: 1, lastNotOwnedSession: 'C' });
  });

  it('an unverified-only owned answer counts as not owned (A2)', () => {
    const rec = record({ notOwnedSessions: 1, lastNotOwnedSession: 'A' });
    const b = ctx({ sessionId: 'B' });
    const { state } = run(initialEntitlementState(rec, b), [{ type: 'started' }, query(ok(fakeTx({ verified: false })), 'launch')], b);
    expect(state.status).toBe('free');
  });

  it('an explicit revocation → free at once', () => {
    const { state, effects } = run(settled(record()), [query(ok(fakeTx({ state: 'revoked' })))]);
    expect(state.status).toBe('free');
    expect(types(effects)).toContain('lost');
  });

  it('a revocation update → free at once, streak cleared', () => {
    const { state, effects } = run(settled(record({ notOwnedSessions: 1, lastNotOwnedSession: 'Z' }), ok(fakeTx())), [
      { type: 'store-update', update: { kind: 'transaction', transaction: fakeTx({ state: 'revoked' }) } },
    ]);
    expect(state.status).toBe('free');
    expect(persisted(effects)).toMatchObject({ status: 'free', notOwnedSessions: 0 });
  });

  it('not-owned while free → no change', () => {
    const free = settled(null);
    const { state, effects } = run(free, [query(ok())]);
    expect(state.status).toBe('free');
    expect(types(effects)).not.toContain('persist');
  });
});

describe('FR-009: pending purchases', () => {
  const pendingRecord = (sinceMs = T0) => record({ status: 'pending', source: null, pendingSince: new Date(sinceMs).toISOString() });

  it('a verified purchased update → premium and finish', () => {
    const { state, effects } = run(settled(pendingRecord(), ok(fakeTx({ state: 'pending' }))), [
      { type: 'store-update', update: { kind: 'transaction', transaction: fakeTx({ acknowledged: false, token: 't9' }) } },
    ]);
    expect(state.status).toBe('premium');
    expect(types(effects)).toEqual(['persist', 'finish', 'gained', 'schedule']);
    expect(effects).toContainEqual({ type: 'finish', token: 't9' });
  });

  it('pending-ended with the screen open → free and the pending-failed message', () => {
    const open = run(settled(pendingRecord(), ok(fakeTx({ state: 'pending' }))), [{ type: 'screen-opened', requestedClassifier: null }]).state;
    const { state } = run(open, [{ type: 'store-update', update: { kind: 'pending-ended', reason: 'declined' } }]);
    expect(state.status).toBe('free');
    expect(state.message).toMatchObject({ id: 'pending-failed', key: 'premium.pending.failed' });
    expect(state.notices).toEqual([]);
  });

  it('pending-ended with the screen closed → free and a pending-failed notice', () => {
    const { state } = run(settled(pendingRecord(), ok(fakeTx({ state: 'pending' }))), [{ type: 'store-update', update: { kind: 'pending-ended', reason: 'declined' } }]);
    expect(state.status).toBe('free');
    expect(state.notices).toEqual([{ kind: 'pending-failed' }]);
    expect(state.message).toBeNull();
  });

  it('a query without it on a store that lists pending → free', () => {
    const { state } = run(settled(pendingRecord(), ok(fakeTx({ state: 'pending' }))), [query(ok())]);
    expect(state.status).toBe('free');
  });

  it('a query without it on a store that cannot list pending → pending until 24 h after pendingSince (A-9)', () => {
    const ios = ctx({ listsPending: false });
    const before = run(settled(pendingRecord(), ok(), ios), [query(ok())], { ...ios, nowMs: T0 + 23 * HOUR }).state;
    expect(before.status).toBe('pending');
    const after = run(before, [query(ok())], { ...ios, nowMs: T0 + 24 * HOUR }).state;
    expect(after.status).toBe('free');
    expect(after.notices).toEqual([{ kind: 'pending-failed' }]);
  });

  it('a pending query answer keeps pendingSince', () => {
    const { state } = run(settled(pendingRecord(T0 - HOUR), ok(fakeTx({ state: 'pending' }))), [query(ok(fakeTx({ state: 'pending' })))]);
    expect(state.record?.pendingSince).toBe(new Date(T0 - HOUR).toISOString());
  });
});

describe('FR-011 / FR-012: query schedule', () => {
  it.each<[string, EntitlementEvent[]]>([
    ['started', [{ type: 'started' }]],
    ['foreground', [{ type: 'foreground' }]],
    ['screen-opened', [{ type: 'screen-opened', requestedClassifier: null }]],
  ])('%s queries', (_name, events) => {
    const base = events[0]?.type === 'started' ? initialEntitlementState(null, ctx()) : settled(null);
    const { effects } = run(base, events);
    expect(effects.some((e) => e.type === 'query')).toBe(true);
  });

  it('restore-tapped restores (a query on the store)', () => {
    expect(run(settled(null), [{ type: 'restore-tapped' }]).effects).toEqual([{ type: 'restore' }]);
  });

  it('started and screen-opened load the product', () => {
    expect(types(run(initialEntitlementState(null, ctx()), [{ type: 'started' }]).effects)).toEqual(['query', 'load-product']);
    expect(types(run(settled(null), [{ type: 'screen-opened', requestedClassifier: null }]).effects)).toEqual(['query', 'load-product']);
  });

  it('started twice queries once', () => {
    const once = run(initialEntitlementState(null, ctx()), [{ type: 'started' }]).state;
    expect(run(once, [{ type: 'started' }]).effects).toEqual([]);
  });

  it('pending → schedule in retryMs', () => {
    const { effects } = run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'pending' } }]);
    expect(effects).toContainEqual({ type: 'schedule', atMs: T0 + RETRY });
  });

  it('background → schedule(null); foreground → a query', () => {
    const failed = run(settled(null), [query(FAILED)]).state;
    const bg = run(failed, [{ type: 'background' }]);
    expect(bg.effects).toEqual([{ type: 'schedule', atMs: null }]);
    expect(bg.state.nextQueryAtMs).toBeNull();
    expect(run(bg.state, [{ type: 'timer' }]).effects).toEqual([]);
    expect(run(bg.state, [{ type: 'foreground' }]).effects).toEqual([{ type: 'query', reason: 'resume' }]);
  });

  it('settled → schedule(null)', () => {
    const pending = run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'pending' } }]).state;
    expect(pending.nextQueryAtMs).toBe(T0 + RETRY);
    const { effects, state } = run(pending, [{ type: 'store-update', update: { kind: 'transaction', transaction: fakeTx() } }]);
    expect(effects).toContainEqual({ type: 'schedule', atMs: null });
    expect(state.nextQueryAtMs).toBeNull();
  });

  it('a query in flight replaces the timer; its failure schedules again', () => {
    const failed = run(settled(null), [query(FAILED)]).state;
    const resumed = run(failed, [{ type: 'foreground' }]);
    expect(resumed.effects).toEqual([{ type: 'query', reason: 'resume' }, { type: 'schedule', atMs: null }]);
    expect(run(resumed.state, [query(FAILED)]).effects).toEqual([{ type: 'schedule', atMs: T0 + RETRY }]);
  });

  it('the timer retries the query', () => {
    const failed = run(settled(null), [query(FAILED)]).state;
    expect(run(failed, [{ type: 'timer' }], ctx({ nowMs: T0 + RETRY })).effects).toEqual([{ type: 'query', reason: 'retry' }]);
  });

  it('a query requested while one is in flight runs once afterwards', () => {
    const inFlight = run(settled(null), [{ type: 'foreground' }]).state;
    expect(inFlight.queryInFlight).toBe(true);
    const second = run(inFlight, [{ type: 'screen-opened', requestedClassifier: null }, { type: 'foreground' }]);
    expect(types(second.effects)).not.toContain('query');
    const after = run(second.state, [query(ok())]);
    expect(after.effects.filter((e) => e.type === 'query')).toEqual([{ type: 'query', reason: 'screen' }]);
    expect(run(after.state, [query(ok())]).effects.filter((e) => e.type === 'query')).toEqual([]);
  });
});

describe('FR-013: existing buyers on first launch', () => {
  it('no record + owned on started → premium with no user event, persist then finish', () => {
    const { state, effects } = run(initialEntitlementState(null, ctx()), [{ type: 'started' }, query(ok(fakeTx({ acknowledged: false, token: 'old' })), 'launch')]);
    expect(state.status).toBe('premium');
    expect(types(effects).slice(0, 2)).toEqual(['persist', 'finish']);
    expect(persisted(effects)).toMatchObject({ status: 'premium', source: 'purchase', ackDue: true });
  });
});

describe('FR-015: one request at a time', () => {
  it('purchase-tapped while busy → no effect', () => {
    const busy = run(settled(null), [{ type: 'purchase-tapped' }]).state;
    expect(busy.busy).toBe('purchase');
    expect(run(busy, [{ type: 'purchase-tapped' }]).effects).toEqual([]);
  });

  it('restore-tapped while purchasing → no effect; purchase-tapped while restoring → no effect', () => {
    const purchasing = run(settled(null), [{ type: 'purchase-tapped' }]).state;
    expect(run(purchasing, [{ type: 'restore-tapped' }]).effects).toEqual([]);
    const restoring = run(settled(null), [{ type: 'restore-tapped' }]).state;
    expect(run(restoring, [{ type: 'purchase-tapped' }]).effects).toEqual([]);
  });

  it('purchase-tapped without product details or while not free → no effect', () => {
    const noProduct = run(initialEntitlementState(null, ctx()), [{ type: 'started' }, { type: 'product-loaded', product: null }]).state;
    expect(run(noProduct, [{ type: 'purchase-tapped' }]).effects).toEqual([]);
    expect(run(settled(record(), ok(fakeTx())), [{ type: 'purchase-tapped' }]).effects).toEqual([]);
  });
});

describe('FR-016: purchase outcomes', () => {
  const purchase = (result: PurchaseResult, from: EntitlementState = settled(null)) =>
    run(from, [{ type: 'screen-opened', requestedClassifier: null }, query(ok(), 'screen'), { type: 'purchase-tapped' }, { type: 'purchase-finished', result }]);

  it.each<[string, PurchaseResult, string, string]>([
    ['success', { kind: 'purchased', transaction: fakeTx({ acknowledged: false }) }, 'success', 'premium'],
    ['pending', { kind: 'pending' }, 'pending', 'pending'],
    ['canceled', { kind: 'failed', failure: 'canceled' }, 'canceled', 'free'],
    ['declined', { kind: 'failed', failure: 'declined' }, 'declined', 'free'],
    ['network error', { kind: 'failed', failure: 'network' }, 'error', 'free'],
    ['service error', { kind: 'failed', failure: 'service' }, 'error', 'free'],
    ['unknown error', { kind: 'failed', failure: 'unknown' }, 'error', 'free'],
    ['unverified', { kind: 'purchased', transaction: fakeTx({ verified: false, acknowledged: false }) }, 'unverified', 'free'],
    ['unavailable', { kind: 'failed', failure: 'unavailable' }, 'unavailable', 'free'],
  ])('%s → message %s, status %s', (_name, result, messageId, status) => {
    const { state } = purchase(result);
    expect(state.message?.id).toBe(messageId);
    expect(state.status).toBe(status);
    expect(state.busy).toBeNull();
  });

  it('canceled is neutral, errors are error-styled, success is celebratory', () => {
    expect(purchase({ kind: 'failed', failure: 'canceled' }).state.message?.tone).toBe('neutral');
    expect(purchase({ kind: 'failed', failure: 'declined' }).state.message?.tone).toBe('error');
    expect(purchase({ kind: 'purchased', transaction: fakeTx() }).state.message?.tone).toBe('celebratory');
  });

  it('already-owned → a query, then success when owned (A-20)', () => {
    const asked = purchase({ kind: 'failed', failure: 'already-owned' });
    expect(asked.effects).toContainEqual({ type: 'query', reason: 'already-owned' });
    expect(asked.state.busy).toBe('purchase');
    const confirmed = run(asked.state, [{ type: 'query-finished', reason: 'already-owned', result: ok(fakeTx()) }]).state;
    expect(confirmed).toMatchObject({ status: 'premium', busy: null });
    expect(confirmed.message?.id).toBe('already-owned');
  });

  it('already-owned → error when the query does not confirm it', () => {
    const asked = purchase({ kind: 'failed', failure: 'already-owned' }).state;
    expect(run(asked, [{ type: 'query-finished', reason: 'already-owned', result: ok() }]).state.message?.id).toBe('error');
    expect(run(asked, [{ type: 'query-finished', reason: 'already-owned', result: FAILED }]).state).toMatchObject({ status: 'free', message: { id: 'error' } });
  });

  it('the next action clears the message; closing the screen clears it', () => {
    const canceled = purchase({ kind: 'failed', failure: 'canceled' }).state;
    expect(run(canceled, [{ type: 'purchase-tapped' }]).state.message).toBeNull();
    expect(run(canceled, [{ type: 'screen-closed' }]).state.message).toBeNull();
  });
});

describe('FR-017: acknowledgement after the record is written', () => {
  it('verified unacknowledged → persist before finish', () => {
    const { effects } = run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'purchased', transaction: fakeTx({ acknowledged: false, token: 'n' }) } }]);
    const kinds = types(effects);
    expect(kinds.indexOf('persist')).toBeLessThan(kinds.indexOf('finish'));
  });

  it('finished ok:false → ackDue stays and the next query re-emits finish', () => {
    const tx = fakeTx({ acknowledged: false, token: 'n' });
    const bought = run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'purchased', transaction: tx } }]).state;
    const failed = run(bought, [{ type: 'finished', token: 'n', ok: false }]).state;
    expect(failed.record?.ackDue).toBe(true);
    expect(run(failed, [{ type: 'foreground' }, query(ok(tx))]).effects).toContainEqual({ type: 'finish', token: 'n' });
  });

  it('finished ok:true → ackDue cleared and persisted', () => {
    const tx = fakeTx({ acknowledged: false, token: 'n' });
    const bought = run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'purchased', transaction: tx } }]).state;
    const { state, effects } = run(bought, [{ type: 'finished', token: 'n', ok: true }]);
    expect(state.record?.ackDue).toBe(false);
    expect(persisted(effects)).toMatchObject({ ackDue: false });
  });

  it('no duplicate finish while one is in flight', () => {
    const tx = fakeTx({ acknowledged: false, token: 'n' });
    const first = run(settled(null), [query(ok(tx))]).state;
    expect(run(first, [{ type: 'foreground' }, query(ok(tx))]).effects).not.toContainEqual({ type: 'finish', token: 'n' });
  });

  it('unverified → never finish', () => {
    const tx = fakeTx({ acknowledged: false, verified: false });
    expect(types(run(settled(null), [query(ok(tx))]).effects)).not.toContain('finish');
    expect(types(run(settled(null), [{ type: 'purchase-tapped' }, { type: 'purchase-finished', result: { kind: 'purchased', transaction: tx } }]).effects)).not.toContain('finish');
  });
});

describe('FR-028: return to the requested classifier', () => {
  it('premium during the visit → return-classifier on close', () => {
    const { effects } = run(settled(null), [
      { type: 'screen-opened', requestedClassifier: 'character-flaws' },
      { type: 'purchase-tapped' },
      { type: 'purchase-finished', result: { kind: 'purchased', transaction: fakeTx() } },
      { type: 'screen-closed' },
    ]);
    expect(effects).toContainEqual({ type: 'return-classifier', id: 'character-flaws' });
  });

  it('without premium → nothing', () => {
    const { effects } = run(settled(null), [{ type: 'screen-opened', requestedClassifier: 'character-flaws' }, { type: 'screen-closed' }]);
    expect(types(effects)).not.toContain('return-classifier');
  });

  it('without a requested classifier → nothing', () => {
    const { effects } = run(settled(null), [
      { type: 'screen-opened', requestedClassifier: null },
      { type: 'purchase-tapped' },
      { type: 'purchase-finished', result: { kind: 'purchased', transaction: fakeTx() } },
      { type: 'screen-closed' },
    ]);
    expect(types(effects)).not.toContain('return-classifier');
  });
});

describe('A-21: product details retry while the screen is open', () => {
  it('reloads the product every retryMs while the screen lacks details', () => {
    const open = run(settled(null), [{ type: 'screen-opened', requestedClassifier: null }, query(ok(), 'screen'), { type: 'product-loaded', product: null }]);
    expect(open.effects).toContainEqual({ type: 'schedule', atMs: T0 + RETRY });
    const timer = run(open.state, [{ type: 'timer' }]);
    expect(timer.effects).toEqual([{ type: 'load-product' }]);
    expect(run(timer.state, [{ type: 'product-loaded', product: null }]).effects).toEqual([{ type: 'schedule', atMs: T0 + RETRY }]);
  });

  it('stops when the screen closes', () => {
    const open = run(settled(null), [{ type: 'screen-opened', requestedClassifier: null }, query(ok(), 'screen'), { type: 'product-loaded', product: null }]).state;
    expect(run(open, [{ type: 'screen-closed' }]).effects).toEqual([{ type: 'schedule', atMs: null }]);
  });
});

describe('A-22: queries continue while premium', () => {
  it('foreground queries while premium', () => {
    expect(run(settled(record(), ok(fakeTx())), [{ type: 'foreground' }]).effects).toEqual([{ type: 'query', reason: 'resume' }]);
  });
});

describe('restore (FR-014)', () => {
  it('found → premium and restore-found, source restore', () => {
    const { state } = run(settled(null), [{ type: 'restore-tapped' }, { type: 'query-finished', reason: 'restore', result: ok(fakeTx()) }]);
    expect(state).toMatchObject({ status: 'premium', busy: null, message: { id: 'restore-found', key: 'premium.restore.found' } });
    expect(state.record?.source).toBe('restore');
  });

  it('not owned → status unchanged and none', () => {
    const { state } = run(settled(null), [{ type: 'restore-tapped' }, { type: 'query-finished', reason: 'restore', result: ok() }]);
    expect(state).toMatchObject({ status: 'free', message: { id: 'restore-none' } });
  });

  it('failure → status unchanged and unreachable', () => {
    const pending = settled(record({ status: 'pending', source: null, pendingSince: new Date(T0).toISOString() }), ok(fakeTx({ state: 'pending' })));
    const { state } = run(pending, [{ type: 'restore-tapped' }, { type: 'query-finished', reason: 'restore', result: FAILED }]);
    expect(state).toMatchObject({ status: 'pending', message: { id: 'restore-unreachable' } });
  });
});

describe('FR-024: Family Sharing', () => {
  it('family ownership → premium with source family', () => {
    const { state } = run(settled(null), [query(ok(fakeTx({ ownership: 'family' })))]);
    expect(state.record).toMatchObject({ status: 'premium', source: 'family' });
  });
});

describe('notices', () => {
  it('notice-consumed removes one notice', () => {
    const lost = run(settled(record(), ok(fakeTx())), [query(ok(fakeTx({ state: 'revoked' })))]).state;
    expect(lost.notices).toHaveLength(1);
    expect(run(lost, [{ type: 'notice-consumed' }]).state.notices).toEqual([]);
  });
});
