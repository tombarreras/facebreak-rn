// The entitlement reducer (006 contracts/premium-core.md § entitlementReducer; data-model.md
// § EntitlementState, § State transitions; research §7). Every entitlement rule of FR-004 to FR-017
// and FR-028 is decided here; PremiumController only runs the effects and feeds results back.
import type { EntitlementStatus } from '../classifiers/entitlements.ts';
import type { AppMessageKey } from '../i18n/messages.ts';
import { ENTITLEMENT_RECORD_VERSION, NOT_OWNED_SESSIONS_TO_DOWNGRADE, PENDING_EXPIRY_MS } from './constants.ts';
import type { MessageTone, PurchaseOutcome, RestoreResult } from './outcomes.ts';
import { OUTCOME_MESSAGES, outcomeForFailure, RESTORE_MESSAGES } from './outcomes.ts';
import type { EntitlementRecord, EntitlementSource } from './record.ts';
import { serializeEntitlementRecord } from './record.ts';
import type { ProductDetails, PurchaseResult, QueryResult, StoreTransaction, StoreUpdate } from './store-port.ts';
import type { ExpectedPurchase, QueryClassification } from './verify.ts';
import { classifyQuery, verifyPurchase } from './verify.ts';

export interface ReducerContext {
  readonly sessionId: string;
  readonly nowMs: number;
  readonly retryMs: number;
  readonly listsPending: boolean;
  readonly expected: ExpectedPurchase;
}

export type QueryReason = 'launch' | 'resume' | 'screen' | 'restore' | 'retry' | 'already-owned' | 'update';

/** The Premium screen's message (FR-014, FR-016, FR-009); `id` names its test ID suffix. */
export type ScreenMessageId =
  | 'success'
  | 'pending'
  | 'canceled'
  | 'declined'
  | 'error'
  | 'already-owned'
  | 'unverified'
  | 'unavailable'
  | 'restore-found'
  | 'restore-none'
  | 'restore-unreachable'
  | 'pending-failed';

export interface ScreenMessage {
  readonly id: ScreenMessageId;
  readonly key: AppMessageKey;
  readonly tone: MessageTone;
  /** Increments per message, so the same message twice is announced twice. */
  readonly seq: number;
}

/** Camera-screen notices (A-16, A-17), each consumed once. */
export type MainNotice = { readonly kind: 'lost'; readonly switched: boolean } | { readonly kind: 'pending-failed' };

export interface EntitlementState {
  /** Last persisted value; null = no cache. */
  readonly record: EntitlementRecord | null;
  readonly status: EntitlementStatus;
  /** A store query completed (success or failure) this session. */
  readonly answered: boolean;
  readonly startedAtMs: number;
  readonly started: boolean;
  readonly product: ProductDetails | null | 'loading';
  /** FR-015: at most one purchase or restore. */
  readonly busy: null | 'purchase' | 'restore';
  readonly queryInFlight: boolean;
  /** A query requested while one runs: run once afterwards. */
  readonly queryQueued: QueryReason | null;
  /** The last routine query failed (FR-007, FR-012 retry). */
  readonly lastQueryFailed: boolean;
  readonly message: ScreenMessage | null;
  readonly messageSeq: number;
  readonly notices: readonly MainNotice[];
  readonly screenOpen: boolean;
  /** FR-028. */
  readonly requestedClassifier: string | null;
  /** FR-012: timers only in the foreground. */
  readonly foreground: boolean;
  readonly nextQueryAtMs: number | null;
  /** Tokens whose finish is in flight (no duplicate acknowledgement). */
  readonly finishing: readonly string[];
}

export type EntitlementEvent =
  | { readonly type: 'started' }
  | { readonly type: 'foreground' }
  | { readonly type: 'background' }
  | { readonly type: 'screen-opened'; readonly requestedClassifier: string | null }
  | { readonly type: 'screen-closed' }
  | { readonly type: 'purchase-tapped' }
  | { readonly type: 'restore-tapped' }
  | { readonly type: 'query-finished'; readonly reason: QueryReason; readonly result: QueryResult }
  | { readonly type: 'product-loaded'; readonly product: ProductDetails | null }
  | { readonly type: 'purchase-finished'; readonly result: PurchaseResult }
  | { readonly type: 'store-update'; readonly update: StoreUpdate }
  | { readonly type: 'persisted' }
  | { readonly type: 'finished'; readonly token: string; readonly ok: boolean }
  | { readonly type: 'timer' }
  | { readonly type: 'notice-consumed' };

export type EntitlementEffect =
  | { readonly type: 'query'; readonly reason: QueryReason }
  | { readonly type: 'restore' }
  | { readonly type: 'load-product' }
  | { readonly type: 'purchase' }
  | { readonly type: 'persist'; readonly record: EntitlementRecord | null }
  /** Runs only after the preceding persist settled (A-11). */
  | { readonly type: 'finish'; readonly token: string }
  | { readonly type: 'schedule'; readonly atMs: number | null }
  /** Premium → free; AppServices decides whether the selection switched (research §9). */
  | { readonly type: 'lost' }
  | { readonly type: 'gained' }
  | { readonly type: 'return-classifier'; readonly id: string };

export interface EntitlementTransition {
  readonly state: EntitlementState;
  readonly effects: readonly EntitlementEffect[];
}

export function initialEntitlementState(record: EntitlementRecord | null, ctx: Pick<ReducerContext, 'nowMs'>): EntitlementState {
  return {
    record,
    status: record?.status ?? 'free',
    answered: false,
    startedAtMs: ctx.nowMs,
    started: false,
    product: 'loading',
    busy: null,
    queryInFlight: false,
    queryQueued: null,
    lastQueryFailed: false,
    message: null,
    messageSeq: 0,
    notices: [],
    screenOpen: false,
    requestedClassifier: null,
    foreground: true,
    nextQueryAtMs: null,
    finishing: [],
  };
}

const EMPTY_RECORD: EntitlementRecord = {
  version: ENTITLEMENT_RECORD_VERSION,
  status: 'free',
  source: null,
  lastConfirmedAt: null,
  pendingSince: null,
  notOwnedSessions: 0,
  lastNotOwnedSession: null,
  ackDue: false,
};

const OUTCOME_IDS: Readonly<Record<PurchaseOutcome, ScreenMessageId>> = {
  success: 'success',
  pending: 'pending',
  canceled: 'canceled',
  declined: 'declined',
  error: 'error',
  'already-owned': 'already-owned',
  'verification-failed': 'unverified',
  unavailable: 'unavailable',
};

const RESTORE_IDS: Readonly<Record<RestoreResult, ScreenMessageId>> = { restored: 'restore-found', none: 'restore-none', unreachable: 'restore-unreachable' };

/** Reasons that share one in-flight query (coalesced); restore and already-owned run on their own. */
const ROUTINE: ReadonlySet<QueryReason> = new Set<QueryReason>(['launch', 'resume', 'screen', 'retry', 'update']);

export const isProductDetails = (product: EntitlementState['product']): product is ProductDetails => product !== null && product !== 'loading';

/** A mutable working copy of one transition. */
class Step {
  s: { -readonly [K in keyof EntitlementState]: EntitlementState[K] };
  readonly effects: EntitlementEffect[] = [];
  private readonly ctx: ReducerContext;

  constructor(state: EntitlementState, ctx: ReducerContext) {
    this.s = { ...state };
    this.ctx = ctx;
  }

  private now(): string {
    return new Date(this.ctx.nowMs).toISOString();
  }

  setRecord(record: EntitlementRecord | null): void {
    const before = this.s.record ? serializeEntitlementRecord(this.s.record) : null;
    const after = record ? serializeEntitlementRecord(record) : null;
    this.s.record = record;
    this.s.status = record?.status ?? 'free';
    if (before !== after) this.effects.push({ type: 'persist', record });
  }

  patch(fields: Partial<EntitlementRecord>): EntitlementRecord {
    return { ...(this.s.record ?? EMPTY_RECORD), ...fields };
  }

  message(id: ScreenMessageId, key: AppMessageKey, tone: MessageTone): void {
    this.s.messageSeq += 1;
    this.s.message = { id, key, tone, seq: this.s.messageSeq };
  }

  outcome(outcome: PurchaseOutcome): void {
    const { key, tone } = OUTCOME_MESSAGES[outcome];
    this.message(OUTCOME_IDS[outcome], key, tone);
  }

  restoreResult(result: RestoreResult): void {
    const { key, tone } = RESTORE_MESSAGES[result];
    this.message(RESTORE_IDS[result], key, tone);
  }

  requestQuery(reason: QueryReason): void {
    if (!ROUTINE.has(reason)) {
      this.effects.push({ type: 'query', reason });
      return;
    }
    if (this.s.queryInFlight) {
      this.s.queryQueued ??= reason;
      return;
    }
    this.s.queryInFlight = true;
    this.effects.push({ type: 'query', reason });
  }

  loadProduct(): void {
    if (!isProductDetails(this.s.product)) this.s.product = 'loading';
    this.effects.push({ type: 'load-product' });
  }

  /** A verified purchase: premium, streak cleared, then acknowledged after the write (FR-017). */
  becomePremium(tx: StoreTransaction, source: EntitlementSource): void {
    const wasPremium = this.s.status === 'premium';
    const kept = wasPremium && this.s.record?.source ? this.s.record.source : source;
    this.setRecord(
      this.patch({
        status: 'premium',
        source: tx.ownership === 'family' ? 'family' : source === 'restore' ? 'restore' : kept,
        lastConfirmedAt: this.now(),
        pendingSince: null,
        notOwnedSessions: 0,
        lastNotOwnedSession: null,
        ackDue: !tx.acknowledged,
      }),
    );
    if (!tx.acknowledged && !this.s.finishing.includes(tx.token)) {
      this.s.finishing = [...this.s.finishing, tx.token];
      this.effects.push({ type: 'finish', token: tx.token });
    }
    if (!wasPremium) this.effects.push({ type: 'gained' });
  }

  becomePending(): void {
    if (this.s.status === 'premium') return;
    const since = this.s.status === 'pending' && this.s.record?.pendingSince ? this.s.record.pendingSince : this.now();
    this.setRecord(this.patch({ status: 'pending', source: null, pendingSince: since, notOwnedSessions: 0, lastNotOwnedSession: null }));
  }

  /** Premium or pending → free. `lost` and the pending-failed message follow the previous status. */
  becomeFree(): void {
    const previous = this.s.status;
    if (previous === 'free') return;
    this.setRecord(
      this.patch({ status: 'free', source: null, lastConfirmedAt: this.now(), pendingSince: null, notOwnedSessions: 0, lastNotOwnedSession: null, ackDue: false }),
    );
    if (previous === 'premium') {
      this.effects.push({ type: 'lost' });
      this.s.notices = [...this.s.notices, { kind: 'lost', switched: false }];
    } else if (this.s.screenOpen) {
      this.message('pending-failed', 'premium.pending.failed', 'error');
    } else {
      this.s.notices = [...this.s.notices, { kind: 'pending-failed' }];
    }
  }

  /** FR-008 (premium), FR-009 and A-9 (pending); nothing while free. */
  notOwned(): void {
    const record = this.s.record;
    if (this.s.status === 'premium') {
      if (record?.lastNotOwnedSession === this.ctx.sessionId) return;
      const count = (record?.notOwnedSessions ?? 0) + 1;
      if (count >= NOT_OWNED_SESSIONS_TO_DOWNGRADE) this.becomeFree();
      else this.setRecord(this.patch({ notOwnedSessions: 1, lastNotOwnedSession: this.ctx.sessionId }));
      return;
    }
    if (this.s.status === 'pending') {
      if (this.ctx.listsPending) {
        this.becomeFree();
        return;
      }
      const since = record?.pendingSince ? Date.parse(record.pendingSince) : Number.NaN;
      if (Number.isNaN(since)) this.setRecord(this.patch({ pendingSince: this.now() }));
      else if (this.ctx.nowMs - since >= PENDING_EXPIRY_MS) this.becomeFree();
    }
  }

  apply(classification: QueryClassification, reason: QueryReason): void {
    switch (classification.kind) {
      case 'owned':
        this.becomePremium(classification.transaction, reason === 'restore' ? 'restore' : 'purchase');
        return;
      case 'pending':
        if (this.s.status === 'premium') this.notOwned();
        else this.becomePending();
        return;
      case 'revoked':
        this.becomeFree();
        return;
      case 'not-owned':
        this.notOwned();
        return;
    }
  }

  /** FR-012, A-21: one timer while pending, after a failed query, or while the screen lacks a price. */
  reschedule(): void {
    const s = this.s;
    const needed = s.started && s.foreground && !s.queryInFlight && (s.lastQueryFailed || s.status === 'pending' || (s.screenOpen && s.product === null));
    if (needed && s.nextQueryAtMs === null) {
      s.nextQueryAtMs = this.ctx.nowMs + this.ctx.retryMs;
      this.effects.push({ type: 'schedule', atMs: s.nextQueryAtMs });
    } else if (!needed && s.nextQueryAtMs !== null) {
      s.nextQueryAtMs = null;
      this.effects.push({ type: 'schedule', atMs: null });
    }
  }

  done(): EntitlementTransition {
    return { state: this.s, effects: this.effects };
  }
}

function queryFinished(step: Step, reason: QueryReason, result: QueryResult, ctx: ReducerContext): void {
  const s = step.s;
  s.answered = true;
  const routine = ROUTINE.has(reason);
  if (routine) {
    s.queryInFlight = false;
    s.lastQueryFailed = !result.ok;
  } else {
    s.busy = null;
  }
  if (!result.ok) {
    // FR-007: a failed query never changes the status.
    if (reason === 'restore') step.restoreResult('unreachable');
    if (reason === 'already-owned') step.outcome('error');
  } else {
    const classification = classifyQuery(result, ctx.expected);
    step.apply(classification, reason);
    if (reason === 'restore') step.restoreResult(classification.kind === 'owned' ? 'restored' : 'none');
    // A-20: the store said "already owned"; a verified purchase confirms it, anything else is an error.
    if (reason === 'already-owned') step.outcome(classification.kind === 'owned' ? 'already-owned' : 'error');
  }
  if (routine && s.queryQueued !== null) {
    const next = s.queryQueued;
    s.queryQueued = null;
    step.requestQuery(next);
  }
}

function purchaseFinished(step: Step, result: PurchaseResult, ctx: ReducerContext): void {
  const s = step.s;
  s.busy = null;
  switch (result.kind) {
    case 'purchased':
      if (verifyPurchase(result.transaction, ctx.expected)) {
        step.becomePremium(result.transaction, 'purchase');
        step.outcome('success');
      } else {
        // FR-017, FR-018: never granted, never acknowledged.
        step.outcome('verification-failed');
      }
      return;
    case 'pending':
      step.becomePending();
      step.outcome(s.status === 'premium' ? 'success' : 'pending');
      return;
    case 'failed': {
      const outcome = outcomeForFailure(result.failure);
      if (outcome === 'already-owned') {
        s.busy = 'purchase';
        step.requestQuery('already-owned');
        return;
      }
      step.outcome(outcome);
      return;
    }
  }
}

function storeUpdate(step: Step, update: StoreUpdate, ctx: ReducerContext): void {
  const s = step.s;
  switch (update.kind) {
    case 'transaction': {
      const tx = update.transaction;
      if (!verifyPurchase(tx, ctx.expected)) return;
      if (tx.state === 'purchased') {
        const wasPremium = s.status === 'premium';
        step.becomePremium(tx, 'purchase');
        if (!wasPremium && s.screenOpen && s.busy !== 'purchase') step.outcome('success');
      } else if (tx.state === 'pending') {
        step.becomePending();
      } else {
        step.becomeFree();
      }
      return;
    }
    case 'pending-ended':
      if (s.status === 'pending') step.becomeFree();
      return;
    case 'purchase-failed':
      if (s.screenOpen && s.busy === null) step.outcome(outcomeForFailure(update.failure) === 'already-owned' ? 'error' : outcomeForFailure(update.failure));
      return;
  }
}

export function entitlementReducer(state: EntitlementState, event: EntitlementEvent, ctx: ReducerContext): EntitlementTransition {
  const step = new Step(state, ctx);
  const s = step.s;
  switch (event.type) {
    case 'started':
      if (s.started) return { state, effects: [] };
      s.started = true;
      s.startedAtMs = ctx.nowMs;
      // FR-011, FR-013: query at launch; product details for the Premium screen.
      step.requestQuery('launch');
      step.loadProduct();
      break;
    case 'foreground':
      s.foreground = true;
      if (s.started) step.requestQuery('resume');
      break;
    case 'background':
      // FR-012: no timers in the background.
      s.foreground = false;
      s.nextQueryAtMs = null;
      return { state: s, effects: [{ type: 'schedule', atMs: null }] };
    case 'screen-opened':
      s.screenOpen = true;
      // FR-028: only a classifier the user could not use yet is returned on close.
      s.requestedClassifier = s.status === 'premium' ? null : event.requestedClassifier;
      s.message = null;
      step.requestQuery('screen');
      step.loadProduct();
      break;
    case 'screen-closed':
      // FR-016: the message clears on close; FR-028: return the requested classifier once premium.
      if (s.requestedClassifier !== null && s.status === 'premium') step.effects.push({ type: 'return-classifier', id: s.requestedClassifier });
      s.screenOpen = false;
      s.message = null;
      s.requestedClassifier = null;
      break;
    case 'purchase-tapped':
      // FR-015, FR-022: one request at a time, only while free with product details.
      if (s.busy !== null || s.status !== 'free' || !isProductDetails(s.product)) return { state, effects: [] };
      s.busy = 'purchase';
      s.message = null;
      step.effects.push({ type: 'purchase' });
      break;
    case 'restore-tapped':
      if (s.busy !== null) return { state, effects: [] };
      s.busy = 'restore';
      s.message = null;
      step.effects.push({ type: 'restore' });
      break;
    case 'query-finished':
      queryFinished(step, event.reason, event.result, ctx);
      break;
    case 'product-loaded':
      s.product = event.product;
      break;
    case 'purchase-finished':
      purchaseFinished(step, event.result, ctx);
      break;
    case 'store-update':
      storeUpdate(step, event.update, ctx);
      break;
    case 'persisted':
      return { state, effects: [] };
    case 'finished':
      s.finishing = s.finishing.filter((token) => token !== event.token);
      // FR-017: a failed acknowledgement leaves ackDue; the next query finds it again.
      if (event.ok && s.record?.ackDue) step.setRecord(step.patch({ ackDue: false }));
      break;
    case 'timer':
      s.nextQueryAtMs = null;
      if (!s.foreground) break;
      if (s.lastQueryFailed || s.status === 'pending') step.requestQuery('retry');
      if (s.screenOpen && s.product === null) step.loadProduct();
      break;
    case 'notice-consumed':
      if (s.notices.length === 0) return { state, effects: [] };
      s.notices = s.notices.slice(1);
      break;
  }
  step.reschedule();
  return step.done();
}
