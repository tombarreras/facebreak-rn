# Data Model: Premium Purchase & Restore

All types below live in `packages/core/src/premium/` unless marked. They are plain TypeScript data;
the core imports nothing from React Native or Expo (Principle II). Signatures are in
[contracts/premium-core.md](contracts/premium-core.md).

## Constants

| Name | Value | Source |
|---|---|---|
| `PREMIUM_PRODUCT_ID` | `'premium'` | FR-001, constitution |
| `QUERY_RETRY_MS` | `60_000` | FR-012 (test builds may override, research A-19) |
| `CHECKING_TIMEOUT_MS` | `10_000` | spec Edge Cases "checking" |
| `NOT_OWNED_SESSIONS_TO_DOWNGRADE` | `2` | FR-008 |
| `PENDING_EXPIRY_MS` (stores that can't list pending) | `24 * 3_600_000` | research A-9 |
| `ENTITLEMENT_RECORD_VERSION` | `1` | research §6 |

## EntitlementStatus (existing, 003)

`'free' | 'pending' | 'premium'`. Only `premium` unlocks the premium tier (FR-005; 003
`premiumEntitlements`). Unchanged.

## EntitlementRecord (persisted, FR-006)

The on-device cache, `entitlement.json` (research §6). Key Entities "Entitlement".

| Field | Type | Rule |
|---|---|---|
| `version` | `1` | Any other value → record ignored |
| `status` | `EntitlementStatus` | `free` is written after a downgrade so the streak is cleared |
| `source` | `'purchase' \| 'family' \| 'restore' \| null` | How premium was last confirmed; `null` unless premium |
| `lastConfirmedAt` | ISO-8601 string \| `null` | Last authoritative store answer that confirmed `status`. Diagnostics and tests only, never expiry (A4) |
| `pendingSince` | ISO-8601 string \| `null` | Set when status becomes pending; used only by A-9 |
| `notOwnedSessions` | `0 \| 1` | Consecutive launches whose successful queries said not owned while premium (FR-008). Reaching 2 downgrades, so 2 is never stored |
| `lastNotOwnedSession` | string \| `null` | The `sessionId` that last incremented the count; a second not-owned answer in the same session does not count again (A1) |
| `ackDue` | boolean | A verified purchase is still unacknowledged / unfinished (Key Entities); retries come from query results (FR-017) |

Validation on read: wrong version, unknown status, non-string dates, or `notOwnedSessions` outside
0–1 → the whole record is treated as missing. A missing record means `free` with nothing pending and
"no cache" (first launch: the Premium screen may show "checking").

## SessionContext (input, not persisted)

| Field | Type | Rule |
|---|---|---|
| `sessionId` | string | New per process launch (adapter: launch time + random). A1 |
| `nowMs()` | `() => number` | Injected clock |
| `retryMs` | number | `QUERY_RETRY_MS` or the test override |
| `listsPending` | boolean | From the store's capabilities: Android and fake `true`, iOS `false` (A-9) |

## StoreTransaction (from the store, never created by the app)

Key Entities "Store transaction". What a `StorePort` reports for each purchase it knows.

| Field | Type | Notes |
|---|---|---|
| `productId` | string | Must be `premium` to count |
| `state` | `'purchased' \| 'pending' \| 'revoked'` | `revoked` only from iOS and the fake (A-8) |
| `token` | string | Play purchase token / StoreKit transaction ID; used to acknowledge or finish |
| `acknowledged` | boolean | Play `isAcknowledged`; StoreKit: finished |
| `ownership` | `'purchased' \| 'family'` | iOS `ownershipType` (FR-024); Android and fake `purchased` unless scripted `family` |
| `evidence` | `AndroidEvidence \| AppleEvidence \| FakeEvidence` | Inputs to `verifyPurchase` (research §5) |

`AndroidEvidence`: `{ kind: 'android', originalJson: string, signatureValid: boolean, packageName: string }`.
`AppleEvidence`: `{ kind: 'apple', platformVerified: boolean }`.
`FakeEvidence`: `{ kind: 'fake', verified: boolean }`.

A transaction is **verified** when `verifyPurchase(tx)` is true (FR-018). Unverified transactions are
treated as absent (A2).

## QueryResult

`{ ok: true, transactions: StoreTransaction[] } | { ok: false, failure: StoreFailure }`.

Classification of a successful query (pure function `classifyQuery`):
- `revoked`: a verified `premium` transaction with state `revoked` and no verified purchased one;
- `owned`: a verified purchased `premium` transaction (wins over everything else);
- `pending`: a verified pending `premium` transaction and no purchased one;
- `not-owned`: anything else (empty, other products, unverified only).

## StoreFailure

`'canceled' | 'declined' | 'already-owned' | 'unavailable' | 'network' | 'service' | 'unknown'`.
The adapter maps platform codes to these (research §2, §4); `network`, `service` and `unknown` are all
the "error" outcome (A5, FR-016).

## ProductDetails

Key Entities "Product".

| Field | Type | Notes |
|---|---|---|
| `price` | string | Store-formatted localized price, e.g. `$1.99` |
| `currency` | string | ISO 4217 code, e.g. `USD` |

`null` = unavailable (shown as "Unavailable", Purchase disabled with reason `unavailable`).

## PurchaseResult

`{ kind: 'purchased', transaction } | { kind: 'pending', transaction? } | { kind: 'failed', failure: StoreFailure }`.

## PurchaseOutcome

Key Entities "Purchase outcome"; FR-016 table.

| Outcome | Message key | Resulting status | Tone |
|---|---|---|---|
| `success` | `premium.outcome.success` | premium | celebratory |
| `pending` | `premium.outcome.pending` | pending | info |
| `canceled` | `premium.outcome.canceled` | unchanged | neutral (no error styling) |
| `declined` | `premium.outcome.declined` | unchanged | error |
| `error` | `premium.outcome.error` | unchanged | error |
| `already-owned` | `premium.outcome.alreadyOwned` | premium | success |
| `verification-failed` | `premium.outcome.unverified` | unchanged | error |
| `unavailable` | `premium.outcome.unavailable` | unchanged | error |

Restore results (FR-014): `restored` → `premium.restore.found`; `none` → `premium.restore.none`;
`unreachable` → `premium.restore.unreachable`. Pending ended → `premium.pending.failed`.

## EntitlementState (controller, in memory)

| Field | Type | Notes |
|---|---|---|
| `record` | `EntitlementRecord \| null` | Last persisted value (null = no cache) |
| `status` | `EntitlementStatus` | Derived from the record; `free` when null |
| `answered` | boolean | A store query has completed (success or failure) this session |
| `startedAtMs` | number | For the 10 s "checking" timeout |
| `product` | `ProductDetails \| null \| 'loading'` | |
| `busy` | `null \| 'purchase' \| 'restore'` | FR-015: at most one |
| `queryInFlight` | boolean | Coalesces queries: a query requested while one runs is run once afterwards |
| `message` | `ScreenMessage \| null` | The Premium screen's outcome or restore message; cleared on the next action or when the screen closes (FR-016) |
| `notices` | `MainNotice[]` | For the camera screen (A-16, A-17): `{ kind: 'lost', switched: boolean } \| { kind: 'pending-failed' }`, each consumed once |
| `screenOpen` | boolean | Whether the Premium screen is showing |
| `requestedClassifier` | string \| null | FR-028 |
| `foreground` | boolean | Timers run only in the foreground (FR-012) |
| `nextQueryAtMs` | number \| null | 60 s retry while pending or after a failed query (FR-012); product retry while the screen is open without details (A-21) |

## State transitions (status)

```text
            purchase success / owned query / restore found / pending completes (verified)
   free ─────────────────────────────────────────────────────────────────────────► premium
    │  ▲                                                                              │
    │  │ declined/canceled/expired event; query without it (listsPending);           │
    │  │ query without it after 24 h (!listsPending)                                  │
    ▼  │                                                                              │
  pending ──────── completes (verified) ─────────────────────────────────────────────►│
                                                                                      │
   premium ── explicit revocation (immediate) ───────────────────────────► free       │
   premium ── not-owned in 2nd consecutive session (FR-008) ─────────────► free ◄─────┘
   any     ── failed / offline / timed-out query ───────────────────────► unchanged (FR-007)
```

Streak rules (FR-008, A1, A2):
- owned answer → `notOwnedSessions = 0`, `lastNotOwnedSession = null`;
- not-owned answer while premium and `lastNotOwnedSession !== sessionId` → count + 1, remember the
  session; if the count reaches 2 → free, record written, `lost` notice;
- not-owned answer while premium in the same session → no change;
- not-owned answer while free → no change.

Acknowledgement (FR-017): every verified purchased `premium` transaction with `acknowledged: false`
gives `persist` (if the record changed) and then `acknowledge(token)`, after every purchase, update and
query; a failure leaves `ackDue = true` and the next query retries. Unverified transactions never
give `acknowledge`.

## Derived views

- **IndicatorView** (FR-020): `{ status, icon: 'free' | 'pending' | 'premium', labelKey }`. Exactly
  three states; no "checking" (spec Assumptions).
- **PremiumScreenView** (FR-021, FR-022): status line key (`free | pending | premium | checking`),
  description key, price text or "Unavailable", `purchase: { enabled, reason: null | 'premium' |
  'pending' | 'unavailable' | 'busy' }`, `restore: { visible: status !== 'premium', busy }`,
  `message`. Checking = no record, no answer yet, and less than 10 s since start.
- **Entitlements** (003): `premiumEntitlements(controllerAsStatusSource, CATALOGUE)` — the controller
  implements `EntitlementStatusSource`.

## FakeStoreScript (test builds only, FR-031)

Parsed in the core (`parseFakeStoreScript`), used by `src/testing/fake-store.ts`.

| Field | Type | Default |
|---|---|---|
| `ownership` | `'none' \| 'owned' \| 'family' \| 'pending'` | `none` |
| `product` | `{ price, currency } \| null` | `{ price: '$1.99', currency: 'USD' }` |
| `queries` | `QueryStep[]`: `'ok' \| 'fail' \| { delayMs }` then `ok`/`fail`; the last step repeats | `['ok']` |
| `purchases` | `PurchaseStep[]`: one FR-016 outcome per Purchase tap; the last repeats | `['success']` |
| `restore` | `'auto' \| 'found' \| 'none' \| 'error'` (`auto` = answer from ownership and the query script) | `auto` |
| `acks` | `'ok' \| 'fail'` | `ok` |
| `retryMs` | number | `QUERY_RETRY_MS` |

Events fired later (hidden controls): `pending-completes`, `pending-declined`, `revoke`, `online`
(subsequent queries succeed), `reset` (FR-033: ownership `none`, cache cleared, never a real store).

## Relationships

- `PremiumController` implements `EntitlementStatusSource`; `premiumEntitlements` turns it into the
  `Entitlements` that `SelectionController`, the picker and both screens already use (003).
- `AppServices` owns the one `PremiumController` per process (like the selection) and wires
  `lost` → `selection.entitlementLost()`, status changes → `selection.entitlementsChanged()`, and
  `close()` → `selection.premiumGranted(id)`.
- The `StorePort` is `RealStore` (adapter over `modules/store-billing`) or `FakeStore` (test builds).
