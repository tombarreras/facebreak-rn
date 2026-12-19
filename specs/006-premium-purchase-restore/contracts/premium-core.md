# Contract: Premium core (`packages/core/src/premium/`)

Pure TypeScript, exported from `@facebreak/core` through `premium/index.ts`. No React Native, Expo or
Node imports (Principle II, `core-boundary`). Every module has a `*.test.ts`. Types are in
[data-model.md](../data-model.md).

## Modules

| File | Exports | Requirements |
|---|---|---|
| `constants.ts` | `PREMIUM_PRODUCT_ID`, `QUERY_RETRY_MS`, `CHECKING_TIMEOUT_MS`, `NOT_OWNED_SESSIONS_TO_DOWNGRADE`, `PENDING_EXPIRY_MS` | FR-001, FR-008, FR-012 |
| `store-port.ts` | `StorePort`, `StoreTransaction`, `StoreEvidence`, `QueryResult`, `PurchaseResult`, `ProductDetails`, `StoreFailure`, `StoreUpdate`, `StoreCapabilities` | FR-030 |
| `verify.ts` | `verifyPurchase(tx, expected)`, `classifyQuery(result, expected)` | FR-018, A2, A-13 |
| `outcomes.ts` | `PurchaseOutcome`, `outcomeForFailure(failure)`, `OUTCOME_MESSAGES`, `RESTORE_MESSAGES` | FR-014, FR-016, A5 |
| `record.ts` | `EntitlementRecord`, `parseEntitlementRecord(text)`, `serializeEntitlementRecord(record)`, `EntitlementCachePort` | FR-006 |
| `reducer.ts` | `EntitlementState`, `EntitlementEvent`, `EntitlementEffect`, `initialEntitlementState(record, ctx)`, `entitlementReducer(state, event, ctx)` | FR-004 to FR-012, FR-015 to FR-017, FR-028 |
| `controller.ts` | `PremiumController` | FR-004, FR-011, FR-012, FR-017 |
| `views.ts` | `indicatorView(state)`, `premiumScreenView(state, nowMs)`, `formatPrice(product, messages)` | FR-020 to FR-022 |
| `fake-script.ts` | `FakeStoreScript`, `parseFakeStoreScript(args)`, `FakeStoreScriptError` | FR-031 |

## `StorePort` (FR-030)

```ts
export interface StoreCapabilities {
  /** Android and fake: true. iOS: false (research A-9). */
  readonly listsPending: boolean;
}

export type StoreUpdate =
  | { readonly kind: 'transaction'; readonly transaction: StoreTransaction } // pending completes, Ask to Buy approved, revocation
  | { readonly kind: 'pending-ended'; readonly reason: 'declined' | 'canceled' | 'expired' } // fake; Play via later query
  | { readonly kind: 'purchase-failed'; readonly failure: StoreFailure }; // a result with no waiting purchase() call

export interface StorePort {
  readonly capabilities: StoreCapabilities;
  queryOwned(): Promise<QueryResult>;          // never rejects: failures are { ok: false }
  loadProduct(): Promise<ProductDetails | null>; // null = unavailable; never rejects
  purchase(): Promise<PurchaseResult>;          // never rejects
  restore(): Promise<QueryResult>;             // iOS: AppStore.sync() + query; others: query
  finish(token: string): Promise<boolean>;     // acknowledge (Play) / finish (App Store); false = retry later
  onUpdate(listener: (update: StoreUpdate) => void): () => void;
}
```

The port has no consume, reset or grant method (FR-032). Only the fake store's own test controls can
reset it, outside the port.

## `verifyPurchase` / `classifyQuery`

```ts
export interface ExpectedPurchase { readonly productId: string; readonly packageName?: string }
export function verifyPurchase(tx: StoreTransaction, expected: ExpectedPurchase): boolean;
export function classifyQuery(result: Extract<QueryResult, { ok: true }>, expected: ExpectedPurchase):
  | { readonly kind: 'owned'; readonly transaction: StoreTransaction }
  | { readonly kind: 'pending'; readonly transaction: StoreTransaction }
  | { readonly kind: 'revoked' }
  | { readonly kind: 'not-owned' };
```

Rules (research §5): Android needs `signatureValid`, a JSON object with `packageName ===
evidence.packageName`, `productId === 'premium'` or `productIds` containing it, and `purchaseState`
0 for `purchased` / 4 for `pending`; malformed JSON → false. Apple needs `platformVerified` and the
product ID. Fake uses `verified`. Required tests include each failing field, a tampered JSON with a
valid flag, and a transaction for another product.

## `outcomeForFailure`

`canceled → canceled`, `declined → declined`, `already-owned → already-owned`, `unavailable →
unavailable`, `network | service | unknown → error`.

## `entitlementReducer`

```ts
export interface ReducerContext {
  readonly sessionId: string;
  readonly nowMs: number;
  readonly retryMs: number;
  readonly listsPending: boolean;
  readonly expected: ExpectedPurchase;
}

export type EntitlementEvent =
  | { type: 'started' }                              // launch: query + loadProduct (FR-011, FR-013)
  | { type: 'foreground' } | { type: 'background' }  // resume → query (FR-011); timers off in background
  | { type: 'screen-opened'; requestedClassifier: string | null } // query + loadProduct (FR-011)
  | { type: 'screen-closed' }                        // clears message; returns requested classifier via effect
  | { type: 'purchase-tapped' } | { type: 'restore-tapped' }
  | { type: 'query-finished'; reason: QueryReason; result: QueryResult }
  | { type: 'product-loaded'; product: ProductDetails | null }
  | { type: 'purchase-finished'; result: PurchaseResult }
  | { type: 'store-update'; update: StoreUpdate }
  | { type: 'persisted' }                            // write settled (A-11)
  | { type: 'finished'; token: string; ok: boolean }
  | { type: 'timer' }                                // nextQueryAtMs reached
  | { type: 'notice-consumed' };

export type QueryReason = 'launch' | 'resume' | 'screen' | 'restore' | 'retry' | 'already-owned' | 'update';

export type EntitlementEffect =
  | { type: 'query'; reason: QueryReason } | { type: 'restore' } | { type: 'load-product' }
  | { type: 'purchase' } | { type: 'persist'; record: EntitlementRecord | null }
  | { type: 'finish'; token: string }                // only after the matching persist settled
  | { type: 'schedule'; atMs: number | null }
  | { type: 'lost'; switchedHint: true }             // AppServices decides `switched` (research §9)
  | { type: 'gained' }
  | { type: 'return-classifier'; id: string };      // FR-028

export function entitlementReducer(state: EntitlementState, event: EntitlementEvent, ctx: ReducerContext):
  { readonly state: EntitlementState; readonly effects: readonly EntitlementEffect[] };
```

Required Jest cases (FR-034; one `describe` per rule):
- FR-006: initial state from each record (none, premium, pending, free, malformed → none); premium
  record → `premium` status before any event.
- FR-007: `query-finished` with `ok: false` from every status → status unchanged, `schedule(now + retryMs)`.
- FR-008: premium + not-owned in session A → premium, count 1; again in A → count 1; new session B
  not-owned → free + `lost`; A not-owned, B owned, C not-owned → premium (reset); unverified-only
  owned counts as not-owned; explicit `revoked` → free immediately.
- FR-009: pending → purchased verified update → premium + `finish`; `pending-ended` →
  free + pending-failed message (screen open) or notice (screen closed); listsPending query without
  it → free; !listsPending query without it → pending until 24 h after `pendingSince`, then free.
- FR-011 / FR-012: `started`, `foreground`, `screen-opened`, `restore-tapped` each give a query;
  pending or failed → schedule 60 s; background → `schedule(null)`; settled → `schedule(null)`;
  concurrent query requests coalesce.
- FR-013: no record + owned query on `started` → premium with no user event.
- FR-015: `purchase-tapped` while busy → no effect; `restore-tapped` while purchasing → no effect.
- FR-016: each `PurchaseResult` → the outcome, message and status in the data-model table;
  `already-owned` → query then success-or-error (A-20).
- FR-017: verified unacknowledged → `persist` before `finish`; `finish` failure → `ackDue` true and a
  later query re-emits `finish`; unverified → never `finish`.
- FR-022: purchase enabled only for free + product + not busy, with the reason otherwise.
- FR-028: `screen-opened` with a requested classifier + becomes premium + `screen-closed` →
  `return-classifier`; without premium → nothing.
- Checking: no record, no answer, < 10 s → `checking`; at 10 s or after any answer → `free`.

## `PremiumController`

```ts
export interface PremiumControllerDeps {
  readonly store: StorePort;
  readonly cache: EntitlementCachePort;   // read() is synchronous (A-10); write() async
  readonly clock: { now(): number; setTimer(atMs: number, fire: () => void): () => void };
  readonly sessionId: string;
  readonly retryMs?: number;
  readonly expected: ExpectedPurchase;
}

export class PremiumController implements EntitlementStatusSource {
  constructor(deps: PremiumControllerDeps);   // reads the cache synchronously
  get(): EntitlementStatus;                  // EntitlementStatusSource (003)
  subscribe(listener: () => void): () => void;
  readonly state: EntitlementState;
  start(): void;                              // 'started'; idempotent
  foreground(): void; background(): void;
  openScreen(requestedClassifier?: string): void;
  closeScreen(): string | null;               // the classifier to select (FR-028) or null
  purchase(): void; restore(): void;
  consumeNotice(): MainNotice | null;
  onLost(listener: () => void): () => void;   // AppServices → selection.entitlementLost()
  dispose(): void;
}

export interface EntitlementCachePort {
  read(): EntitlementRecord | null;
  write(record: EntitlementRecord | null): Promise<void>; // null deletes
}
```

The controller runs effects in order, awaiting `persist` before any `finish` that follows it, and
feeds each port result back as an event. It never throws to callers.
