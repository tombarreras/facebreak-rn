# Contract: Fake store, test launch arguments, checks and Maestro flows

FR-030 to FR-034, SC-003, SC-007. Test and development builds only; the production variant ignores
every argument (001 contracts/test-build-launch.md) and its bundle has no fake store (release guard).

## New launch arguments (`src/adapters/launch-args.ts` → `LaunchConfig.store`)

| Argument | Values | Default | Meaning |
|---|---|---|---|
| `store` | `fake` \| `real` | `fake` in test, `real` in development (A-14) | Which `StorePort` |
| `storeOwned` | `none` \| `owned` \| `family` \| `pending` | `none` | Initial ownership on the fake store |
| `storeProduct` | `available` \| `unavailable` | `available` | Product details |
| `storePrice` | `<price>,<currency>` e.g. `$1.99,USD` | `$1.99,USD` | Price when available |
| `storeQuery` | comma list of `ok`, `fail`, `delay:<ms>` (a delay prefixes the next step) | `ok` | One step per owned query, the last repeats |
| `storePurchase` | comma list of `success`, `pending`, `canceled`, `declined`, `error`, `already-owned`, `unverified`, `unavailable` | `success` | One step per Purchase tap, the last repeats |
| `storeRestore` | `auto` \| `found` \| `none` \| `error` | `auto` | Restore result (`auto` = from ownership and `storeQuery`) |
| `storeAck` | `ok` \| `fail` | `ok` | Acknowledge result |
| `storeRetrySeconds` | integer 1–600 | `60` | FR-012 interval (A-19) |
| `entitlement` (003) | `free` \| `pending` \| `premium` | unset | Shorthand (A-15): sets `storeOwned` to `none` / `pending` / `owned` **and** writes the cache to match before the first frame (`free` deletes it). Explicit `store*` arguments win |

Invalid values show `frame-source-error` with the argument name, like every other launch argument.
`parseFakeStoreScript` (core) validates the store arguments; `launch-args.ts` wraps its errors as
`LaunchArgumentsError`.

## Test-only surfaces

| Module (`src/testing/`) | Stub (`src/testing-stub/`) | Marker |
|---|---|---|
| `fake-store.ts`: `createStoreSetup(config, real)` → `{ kind, store, packageName, controls }`; `FakeStore implements StorePort` | returns the real store, `kind: 'real-store-stub'`, no controls | `FACEBREAK_FAKE_STORE` |
| `fake-store-controls.tsx`: hidden buttons and diagnostics | renders nothing | `FACEBREAK_FAKE_STORE_CONTROLS` |

`surfaces.json`: one entry `fake-store` (spec `006-premium-purchase-restore`, requirement
`FR-031, FR-032, FR-033`, both markers, both modules). The 003 `test-entitlement` entry, module,
stub and test are removed; the fake store's tests cover the same three statuses (A-15).

### Hidden controls (rendered in the live screen's diagnostics area and on the Premium screen)

| testID | Effect |
|---|---|
| `fake-store-pending-completes` | Emits a verified purchased transaction for the pending purchase |
| `fake-store-pending-declined` | Emits `pending-ended: declined`; ownership → none |
| `fake-store-revoke` | Emits a revoked transaction; ownership → none |
| `fake-store-online` | Following queries succeed (US1 AC3) |
| `fake-store-reset` | FR-033 "reset to free": ownership → none, cache deleted, controller back to free. Fake only; never calls a real store |

### Diagnostics text

| testID | Value |
|---|---|
| `store-kind` | `fake` or `real` |
| `store-acks` | Number of successful acknowledgements |
| `store-queries` | Number of owned queries answered |
| `entitlement-cache` | Cached status: `none`, `free`, `pending` or `premium` |

## Verify and CI

- `release-guard`: the `fake-store` surface must be in both test bundles and absent from production.
- `unit` (Jest): core `premium/*`, adapters, fake store, UI tests; `tests/repo/premium-privacy.test.ts`
  (research §12); `src/app-config.test.ts` key mod cases; `tests/repo/e2e-flows.test.ts` gains the
  new test IDs.
- `build-android` / `build-ios`: compile `modules/store-billing` (Play Billing 9.2.1, StoreKit 2).
- `permissions`: unchanged (BILLING is not blocked).
- `e2e-android` / `e2e-ios`: the flows below on both platforms.

## Maestro flows (`e2e/flows/`)

All: `appId: com.thomasjbarrerasconsulting.faces.test`, `frameSource: fake`, fixture
`age/pipeline-03`, `clearState: true` unless stated.

| Flow | Story | Arguments | Steps and assertions |
|---|---|---|---|
| `premium-first-launch.yaml` | US1 (AC1, AC2, AC3) | `storeOwned: owned` | `premium-indicator-premium` visible within 5 s; picker → Ancestry → `live-result` matches the Ancestry pattern. Relaunch without `clearState` with `storeQuery: fail` → `premium-indicator-premium` on the first assertion. Relaunch with `clearState`, `storeOwned: owned`, `storeQuery: fail`, `storeRetrySeconds: 2` → `premium-indicator-free`; tap `fake-store-online` → premium within 5 s with no other tap |
| `premium-purchase.yaml` | US2 | defaults (not owned, success, `$1.99,USD`) | Tap `premium-indicator` → `premium-status-free`, `premium-price` "$1.99 (USD)", `premium-restore` visible → tap `premium-purchase` → `premium-status-premium`, `premium-message-success`, `premium-purchase` disabled, `premium-purchase-reason`; `store-acks` = 1; back → `premium-indicator-premium` |
| `premium-locked-classifier.yaml` | US3 | defaults | Age selected → choose Character Flaws → Premium screen → back → picker label contains Age → choose Character Flaws → purchase → back → `live-result` matches `Character Flaws\. .+` |
| `premium-outcome-canceled.yaml` | US4 AC1 | `storePurchase: canceled` | Purchase → `premium-message-canceled`, `premium-status-free`, purchase enabled |
| `premium-outcome-failures.yaml` | US4 AC2–AC5, FR-016 unavailable | `storePurchase: declined,error,unavailable,already-owned` then relaunch with `storePurchase: unverified`, then `storeProduct: unavailable` | Each tap → its `premium-message-<outcome>` and status (declined, error, unavailable → free; already-owned → premium); unverified → free, `store-acks` = 0; unavailable product → `premium-price` "Unavailable", purchase disabled with reason, restore visible |
| `premium-pending.yaml` | US5 (AC1, AC2, AC4, AC5) | `storePurchase: pending` | Purchase → `premium-indicator-pending` / `premium-status-pending`, purchase disabled → `fake-store-pending-completes` → `premium-status-premium`, `store-acks` = 1. Relaunch with `clearState`, pending again → back to camera → `fake-store-pending-declined` → `premium-notice-pending-failed`, `premium-indicator-free`. Relaunch with `entitlement: pending`, `storeQuery: fail`, no clearState → `premium-indicator-pending` |
| `premium-restore.yaml` | US6 | `storeOwned: owned`, `storeQuery: fail`, `storeRestore: found` | Open Premium → `premium-status-free` → `premium-restore` → `premium-message-restore-found`, `premium-status-premium`. Relaunch `storeRestore: none` → `premium-message-restore-none`; relaunch `storeRestore: error` → `premium-message-restore-unreachable` |
| `premium-revoke.yaml` | US7 (AC1, AC3, AC4) | `storeOwned: owned` | Premium → choose Ancestry → `fake-store-revoke` → `premium-indicator-free`, `premium-notice-lost-switched`, picker label Age, `classifier-option-ancestry-premium` visible. Relaunch with `clearState`, `storeOwned: family` → `premium-indicator-premium` |

Existing flows keep passing unchanged through the `entitlement` shorthand (A-15):
`classifiers-premium` (its `premium-requests` counter still counts locked choices, now each also
opens the Premium screen, so the flow presses Back after each one: a flow edit that follows the new
behaviour, not a weakened assertion), `classifier-persistence`, `classifiers-parity`,
`still-reclassify`.
