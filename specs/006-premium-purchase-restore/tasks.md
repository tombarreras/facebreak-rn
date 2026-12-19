---

description: "Task list for feature 006-premium-purchase-restore"
---

# Tasks: Premium Purchase & Restore

**Input**: Design documents from `specs/006-premium-purchase-restore/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module and
a Maestro flow on the fake camera for every user-facing flow, and FR-034 requires a Jest test for every
rule in FR-004 to FR-012 and a Maestro flow per story on both platforms. Every task that changes
behaviour is paired with the test that proves it: core logic with a
`packages/core/src/**/*.test.ts` Jest test (project `core`); the native-module wrapper, adapters,
test-only surfaces, config mods and UI with a `src/**/*.test.ts(x)` or `modules/**/*.test.ts` Jest test
(project `app`, `jest-expo`); repository and verify rules with `scripts/**/*.test.ts` /
`tests/repo/*.test.ts` (project `tooling`); each user story's primary scenario with a Maestro flow
([contracts/test-launch.md](contracts/test-launch.md)) plus its `tests/repo/e2e-flows.test.ts` check.
Model, pipeline, display and share goldens are unchanged (no model or pipeline change, Principle IV)
and keep gating. Within each phase, test tasks come first and MUST fail before the implementation task
they cover is done. Existing tests are never weakened to make them pass; the only edits to existing
tests follow new spec behaviour and are named as such (the `test-entitlement` tests move to the fake
store, research A-15; `classifiers-premium` presses Back after each Premium screen opening).

**Organization**: tasks are grouped by user story in spec priority order: US1 (P1, existing buyers),
US2 (P1, purchase), US3 (P2, locked classifier), US4 (P2, failed outcomes), US5 (P2, pending), US6
(P2, restore), US7 (P3, refunds, revocations, Family Sharing). The entitlement rules for every story
live in one core reducer, so the reducer and its full FR-034 Jest case list are Foundational; each
story phase wires, shows and proves its part end to end.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US7)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- pure core in `packages/core/src/premium/` (plus small changes in `classifiers/picker.ts`,
  `classifiers/entitlements.ts`, `i18n/`, `index.ts`), Jest project `core`
- local Expo module in `modules/store-billing/` (Kotlin, Swift + podspec, TypeScript wrapper, Jest mock)
- Expo app in `app/` and `src/` (adapters in `src/adapters/store/`, UI in `src/ui/premium/`,
  `src/ui/live/`, `src/ui/still/`; test-only code in `src/testing/` with production stubs in
  `src/testing-stub/`), Jest project `app`
- repository tests in `tests/repo/`, verify config in `scripts/verify/`
- Maestro flows in `e2e/flows/`

Data-model citations use the form "data-model.md `Entity.field`". Native behaviour references are in
`C:\projects\tombarreras\facebreak` (read only, never modified), chiefly `BillingHandler.kt`,
`Premium.kt`, `Security.java`, `PremiumStatusActivity.kt` and `activity_premium_status.xml`.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: empty folders, barrels and icon assets, so every later task compiles.

- [X] T001 [P] Create the empty barrel `packages/core/src/premium/index.ts` and add `export * from './premium/index.ts'` to `packages/core/src/index.ts`; create the folders `src/adapters/store/`, `src/ui/premium/` and `modules/store-billing/` (placeholder `index.ts` only where the compiler needs one).
- [X] T002 [P] Copy the native premium icons (research A-18) from `C:\projects\tombarreras\facebreak\app\src\main\res\drawable-{mdpi,xhdpi,xxhdpi}\` (`ic_free`, `ic_premium`, `ic_premium_pending`) to `assets/images/premium/ic_free.png`, `ic_free@2x.png`, `ic_free@3x.png`, `ic_premium*.png`, `ic_premium_pending*.png` (mdpi → @1x, xhdpi → @2x, xxhdpi → @3x). These are the maintainer's own artwork, not fixtures. Covered by T060 (indicator renders each icon) and T066 (screen crown).
- [X] T003 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` and confirm the gate is still green after T001-T002 (no behaviour change).

**Checkpoint**: the folders and assets exist; the gate is still green.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the pure premium core (constants, store port, verification, outcomes, record, reducer,
controller, views, fake-store script), `OpenPremium(requestedId?)`, strings, the fake store and its
controls with the `fake-store` release-guard surface replacing `test-entitlement`, the store launch
arguments with the `entitlement` shorthand, the entitlement cache adapter, the `store-billing` native
module with its mock and real-store adapter, the Play key mod, and the privacy repo test. Every story
needs these.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T004 [P] Write `packages/core/src/premium/constants.test.ts`: `PREMIUM_PRODUCT_ID` = `'premium'`, `QUERY_RETRY_MS` = 60 000, `CHECKING_TIMEOUT_MS` = 10 000, `NOT_OWNED_SESSIONS_TO_DOWNGRADE` = 2, `PENDING_EXPIRY_MS` = 24 h, `ENTITLEMENT_RECORD_VERSION` = 1 (data-model.md § Constants).
- [X] T005 [P] Write `packages/core/src/premium/verify.test.ts` per [contracts/premium-core.md](contracts/premium-core.md) § `verifyPurchase` / `classifyQuery` and research §5, A-13: Android verified only with `signatureValid`, signed JSON `packageName` equal to the evidence `packageName`, `productId` `premium` or `productIds` containing it, and `purchaseState` 0 for `purchased` / 4 for `pending` (data-model.md `StoreTransaction.evidence`, `StoreTransaction.state`); one failing case per field, malformed JSON, a tampered JSON with a valid flag, a transaction for another product (data-model.md `StoreTransaction.productId`); Apple needs `platformVerified` and the product ID; fake uses `verified`. `classifyQuery` per data-model.md § QueryResult: `owned` wins over pending and revoked; `pending` only with no purchased; `revoked` only with a verified revoked and no verified purchased; unverified-only, empty and other-product answers → `not-owned` (A2).
- [X] T006 [P] Write `packages/core/src/premium/outcomes.test.ts`: `outcomeForFailure` maps `canceled`, `declined`, `already-owned`, `unavailable` to themselves and `network`, `service`, `unknown` to `error` (data-model.md § StoreFailure, A5, FR-016); `OUTCOME_MESSAGES` gives each of the eight outcomes its message key and tone from data-model.md § PurchaseOutcome (`canceled` neutral); `RESTORE_MESSAGES` maps `restored`/`none`/`unreachable` to `premium.restore.found`/`none`/`unreachable`; no message key is shared between outcomes.
- [X] T007 [P] Write `packages/core/src/premium/record.test.ts` per data-model.md § EntitlementRecord and research §6: `serializeEntitlementRecord` → `parseEntitlementRecord` round-trips every status (data-model.md `EntitlementRecord.version`, `EntitlementRecord.status`, `EntitlementRecord.source`, `EntitlementRecord.lastConfirmedAt`, `EntitlementRecord.pendingSince`, `EntitlementRecord.notOwnedSessions`, `EntitlementRecord.lastNotOwnedSession`, `EntitlementRecord.ackDue`); the whole record parses as missing (`null`) for a wrong version, an unknown status, a non-string date, `notOwnedSessions` of 2 or -1, a `source` outside the enum, malformed JSON and empty text; `source` is `null` unless the status is premium.
- [X] T008 [P] Write `packages/core/src/premium/reducer.test.ts` with one `describe` per rule, exactly the required case list in contracts/premium-core.md § `entitlementReducer` (FR-034): FR-006 initial states (none, premium, pending, free, malformed → none; premium record → `premium` before any event); FR-007 failed query from every status → unchanged + `schedule(now + retryMs)`; FR-008 streak (session A not-owned → premium count 1; again in A → 1; session B → free + `lost`; A not-owned, B owned, C not-owned → premium; unverified-only owned counts as not-owned; explicit `revoked` → free at once; not-owned while free → no change) per data-model.md `EntitlementRecord.notOwnedSessions` and `EntitlementRecord.lastNotOwnedSession`; FR-009 (pending + verified purchased update → premium + `finish`; `pending-ended` → free + `premium.pending.failed` as the screen message when `screenOpen`, else a `pending-failed` notice; `listsPending` query without it → free; `!listsPending` query without it → pending until `PENDING_EXPIRY_MS` after `EntitlementRecord.pendingSince`, then free, A-9); FR-011/FR-012 (`started`, `foreground`, `screen-opened`, `restore-tapped` each query; pending or failed → schedule 60 s; `background` → `schedule(null)`; settled → `schedule(null)`; a query requested while one is in flight runs once afterwards, data-model.md `EntitlementState.queryInFlight`, `EntitlementState.nextQueryAtMs`); FR-013 (no record + owned on `started` → premium, no user event, `persist` then `finish` when unacknowledged); FR-015 (`purchase-tapped` while busy → no effect; `restore-tapped` while purchasing → no effect; data-model.md `EntitlementState.busy`); FR-016 (each `PurchaseResult` → outcome, message and status of data-model.md § PurchaseOutcome; `already-owned` → query, then success-or-error, A-20; data-model.md `EntitlementState.message`); FR-017 (verified unacknowledged → `persist` before `finish`; `finished ok:false` → `ackDue` true and the next query re-emits `finish`; unverified → never `finish`; data-model.md `EntitlementRecord.ackDue`); FR-028 (`screen-opened` with a requested classifier + premium during the visit + `screen-closed` → `return-classifier`; without premium → none; data-model.md `EntitlementState.requestedClassifier`); A-21 product retry while the screen is open without details; A-22 queries continue while premium; restore (`restore-tapped` → `restore` effect; found → premium + `premium.restore.found`; not owned → status unchanged + `none`; failure → unchanged + `unreachable`); family ownership → `source: 'family'` (data-model.md `StoreTransaction.ownership`, FR-024); `screen-closed` clears the message; `notice-consumed` removes one notice (data-model.md `EntitlementState.notices`).
- [X] T009 [P] Write `packages/core/src/premium/controller.test.ts` with an in-memory `StorePort`, cache and manual clock: the constructor reads the cache synchronously and `get()` is the cached status before `start()` (SC-002); `start()` is idempotent; effects run in order and a `finish` waits for the preceding `persist` to settle, also when the write rejects (A-11); timers are set only in the foreground and cancelled on `background()`; port results are fed back as events; a throwing port never throws to callers; `subscribe` fires on change; `closeScreen()` returns the FR-028 classifier; `consumeNotice()` returns each notice once; `onLost` fires once per downgrade; implements 003's `EntitlementStatusSource` so `premiumEntitlements(controller, CATALOGUE)` unlocks Ancestry and Character Flaws only when premium (FR-002, FR-005); `dispose()` removes the store listener and timers.
- [X] T010 [P] Write `packages/core/src/premium/views.test.ts`: `indicatorView` has exactly three states with icons `free`/`pending`/`premium` and `indicator.<status>` labels, never `checking`; `premiumScreenView` status line `checking` only with no record, no answer and < 10 s since start, else the status (data-model.md `EntitlementState.answered`, `EntitlementState.startedAtMs`); `purchase.enabled` only for free + product + not busy, otherwise the reason `premium`/`pending`/`unavailable`/`busy` (FR-022; data-model.md `EntitlementState.product`); `restore.visible` = status not premium, `restore.busy` while busy (FR-014, US6 AC4); `formatPrice` gives "{price} ({currency})" from data-model.md `ProductDetails.price`, `ProductDetails.currency`, or `premium.price.unavailable` for `null`/`'loading'`.
- [X] T011 [P] Write `packages/core/src/premium/fake-script.test.ts` per data-model.md § FakeStoreScript and contracts/test-launch.md § New launch arguments: defaults (data-model.md `FakeStoreScript.ownership`, `FakeStoreScript.product`, `FakeStoreScript.queries`, `FakeStoreScript.purchases`, `FakeStoreScript.restore`, `FakeStoreScript.acks`, `FakeStoreScript.retryMs`); each valid value of `storeOwned`, `storeProduct`, `storePrice`, `storeQuery` (including `delay:<ms>` prefixing the next step, the last step repeating), `storePurchase` (all eight outcomes incl. `unverified`), `storeRestore`, `storeAck`, `storeRetrySeconds` (1-600 → ms); the `entitlement` shorthand `free`/`pending`/`premium` → ownership `none`/`pending`/`owned` plus the cache seed, with explicit `store*` arguments winning (A-15); `FakeStoreScriptError` naming the argument for every invalid value (unknown word, bad price, `storeRetrySeconds` 0 or 601, empty list).
- [X] T012 [P] Extend `packages/core/src/classifiers/picker.test.ts` and `packages/core/src/preferences/selection.test.ts` (or the existing selection test file) so `OpenPremium` is called with the locked classifier ID (research §9) and the existing cases keep passing.
- [X] T013 [P] Extend `packages/core/src/i18n/messages.test.ts` (its `APP_CONTRACT` table checks `APP_MESSAGE_KEYS` against `en.ts`) for every `premium.*` and `indicator.*` key in [contracts/premium-ui.md](contracts/premium-ui.md) § Strings with the exact English values, and `premium.lost.switched` containing `{classifier}`.
- [X] T014 [P] Write `src/testing/fake-store.test.ts` (move every case of `src/testing/test-entitlement.test.ts` here in fake-store terms, A-15): `createStoreSetup(config, real)` returns `kind: 'fake'` in the test variant by default and `kind: 'real'` with `store: real` and in development (A-14); `FakeStore` implements `StorePort` from the script (queries step by step with delays, purchases per tap with the last repeating, `unverified` → a transaction with `verified: false`, `pending` → pending result, `already-owned`, `restore` `auto`/`found`/`none`/`error`, `acks` `fail` → `finish` false, product available/unavailable, `listsPending` true, `family` → `ownership: 'family'`; a scripted owned or family purchase starts with `acknowledged: false` and is acknowledged after a successful `finish`, A-25); the controls fire `pending-completes`, `pending-declined`, `revoke`, `online` and `reset` (ownership → none, cache deleted, controller back to free, no real-store call, FR-033); counters for queries and acks; the source contains `FACEBREAK_FAKE_STORE`.
- [X] T015 [P] Write `src/testing-stub/fake-store.test.ts` (replacing `src/testing-stub/test-entitlement.test.ts`): the stub returns the passed real store with `kind: 'real-store-stub'` and no controls, contains no `FACEBREAK_FAKE_STORE` marker and no reset or grant path (FR-032).
- [X] T016 [P] Write `src/testing/fake-store-controls.test.tsx` and `src/testing-stub/fake-store-controls.test.tsx`: the test component renders the five hidden buttons (`fake-store-pending-completes`, `-pending-declined`, `-revoke`, `-online`, `-reset`) and the diagnostics `store-kind`, `store-acks`, `store-queries`, `entitlement-cache` with their values from contracts/test-launch.md; it carries `FACEBREAK_FAKE_STORE_CONTROLS`; the stub renders nothing.
- [X] T017 [P] Extend `scripts/verify/release-guard/release-guard.test.ts` for the `fake-store` surface (markers `FACEBREAK_FAKE_STORE`, `FACEBREAK_FAKE_STORE_CONTROLS`, spec `006-premium-purchase-restore`, requirement `FR-031, FR-032, FR-033`) present in both test bundles and absent from production, and remove the `test-entitlement` expectation because that surface is deleted by design (A-15), not to make a test pass; extend `tests/repo/testing-stubs.test.ts` if it lists surfaces by name.
- [X] T018 [P] Extend `src/adapters/launch-args.test.ts`: `LaunchConfig.store` from `store`, `storeOwned`, `storeProduct`, `storePrice`, `storeQuery`, `storePurchase`, `storeRestore`, `storeAck`, `storeRetrySeconds` and the `entitlement` shorthand; invalid values raise `LaunchArgumentsError` naming the argument (shown as `frame-source-error`); the production variant ignores all of them.
- [X] T019 [P] Write `src/adapters/store/entitlement-file.test.ts` with an `expo-file-system` mock: `read()` uses the synchronous text read and returns `null` for a missing, unreadable or malformed file; `write(record)` writes `entitlement.json.part` then moves it over `entitlement.json`; concurrent writes are serialized in call order; `write(null)` deletes the file; a write error rejects without leaving a `.part` file the next read would pick up (research §6, FR-006).
- [X] T020 [P] Write `modules/store-billing/index.test.ts` with `modules/store-billing/mock.ts`: the wrapper exposes `packageName`, `listsPending`, `queryOwned`, `loadProduct`, `purchase`, `restore`, `finish`, `onTransaction` and `onPurchaseFailed` per [contracts/store-billing-module.md](contracts/store-billing-module.md) § JS API, and has no consume, reset or grant function.
- [X] T021 [P] Write `src/adapters/store/real-store.test.ts` with the module mock: `createRealStore` maps Android transactions to `{ kind: 'android', originalJson, signatureValid, packageName }` evidence and iOS ones to `{ kind: 'apple', platformVerified }`; maps every `NativeFailure`; `onTransaction` → `{ kind: 'transaction' }`, `onPurchaseFailed` → `{ kind: 'purchase-failed' }`; `capabilities.listsPending` from the module; `loadProduct` passes `premium`; a rejecting native call resolves as `{ ok: false, failure: 'unknown' }` / `null` / `failed` (the port never rejects).
- [X] T022 [P] Extend `src/config/app-config.test.ts` for `withPlayPublicKey` (research §8, A-12, FR-019): production with no `FACEBREAK_PLAY_PUBLIC_KEY` or a non-base64 / non-ASN.1 value → the manifest mod throws `"FACEBREAK_PLAY_PUBLIC_KEY is required for production builds (006 FR-019)"` and the message does not contain the value; production with a valid synthetic test key generated in the test (never a real key) → one `<meta-data android:name="com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY">` entry; test and development without it → no entry and no throw.
- [X] T023 [P] Write `tests/repo/premium-privacy.test.ts` per research §12: `modules/store-billing` native sources contain no consume or reset call (`consumeAsync`, `consumePurchase`, StoreKit test APIs such as `SKTestSession`); `package.json` has no IAP package (`expo-iap`, `react-native-iap`, `react-native-purchases`, any `*billing*`/`*iap*` npm dependency); `'premium'` as a product ID constant appears only in `packages/core/src/premium/constants.ts` (and tests/fixtures); no tracked file contains a base64 RSA public key (`MIIBIjAN…` pattern) outside test-generated values; no network call other than the store module in `src/adapters/store/`.

### Implementation

- [X] T024 [P] Implement `packages/core/src/premium/constants.ts` per data-model.md § Constants. Passes T004.
- [X] T025 [P] Implement `packages/core/src/premium/store-port.ts` (`StorePort`, `StoreTransaction`, `StoreEvidence`, `QueryResult`, `PurchaseResult`, `ProductDetails`, `StoreFailure`, `StoreUpdate`, `StoreCapabilities`) per contracts/premium-core.md § `StorePort` (data-model.md `StoreTransaction.productId`, `StoreTransaction.state`, `StoreTransaction.token`, `StoreTransaction.acknowledged`, `StoreTransaction.ownership`, `StoreTransaction.evidence`, `ProductDetails.price`, `ProductDetails.currency`; data-model.md `SessionContext.listsPending` as `StoreCapabilities.listsPending`). No consume, reset or grant method (FR-032). Type-only; covered by T005, T009, T014, T021.
- [X] T026 Implement `packages/core/src/premium/verify.ts` (`ExpectedPurchase`, `verifyPurchase`, `classifyQuery`). Passes T005. Depends on T024, T025.
- [X] T027 [P] Implement `packages/core/src/premium/outcomes.ts` (`PurchaseOutcome`, `outcomeForFailure`, `OUTCOME_MESSAGES`, `RESTORE_MESSAGES`). Passes T006. Depends on T025.
- [X] T028 [P] Implement `packages/core/src/premium/record.ts` (`EntitlementRecord`, `parseEntitlementRecord`, `serializeEntitlementRecord`, `EntitlementCachePort`) per data-model.md § EntitlementRecord (data-model.md `EntitlementRecord.version`, `EntitlementRecord.status`, `EntitlementRecord.source`, `EntitlementRecord.lastConfirmedAt`, `EntitlementRecord.pendingSince`, `EntitlementRecord.notOwnedSessions`, `EntitlementRecord.lastNotOwnedSession`, `EntitlementRecord.ackDue`). Passes T007.
- [X] T029 Implement `packages/core/src/premium/reducer.ts` (`ReducerContext`, `EntitlementState`, `EntitlementEvent`, `QueryReason`, `EntitlementEffect`, `MainNotice`, `ScreenMessage`, `initialEntitlementState`, `entitlementReducer`) per contracts/premium-core.md and data-model.md § EntitlementState and § State transitions (data-model.md `EntitlementState.record`, `EntitlementState.status`, `EntitlementState.answered`, `EntitlementState.startedAtMs`, `EntitlementState.product`, `EntitlementState.busy`, `EntitlementState.queryInFlight`, `EntitlementState.message`, `EntitlementState.notices`, `EntitlementState.screenOpen`, `EntitlementState.requestedClassifier`, `EntitlementState.foreground`, `EntitlementState.nextQueryAtMs`; data-model.md `SessionContext.sessionId`, `SessionContext.retryMs`, `SessionContext.listsPending`). Passes T008. Depends on T026-T028.
- [X] T030 Implement `packages/core/src/premium/controller.ts` (`PremiumControllerDeps`, `PremiumController implements EntitlementStatusSource`) per contracts/premium-core.md § `PremiumController` (data-model.md `SessionContext.nowMs` via the injected clock). Passes T009. Depends on T029.
- [X] T031 [P] Implement `packages/core/src/premium/views.ts` (`IndicatorView`, `PremiumScreenView`, `indicatorView`, `premiumScreenView`, `formatPrice`) per data-model.md § Derived views. Passes T010. Depends on T029.
- [X] T032 [P] Implement `packages/core/src/premium/fake-script.ts` (`FakeStoreScript`, `QueryStep`, `PurchaseStep`, `parseFakeStoreScript`, `FakeStoreScriptError`) per data-model.md § FakeStoreScript (data-model.md `FakeStoreScript.ownership`, `FakeStoreScript.product`, `FakeStoreScript.queries`, `FakeStoreScript.purchases`, `FakeStoreScript.restore`, `FakeStoreScript.acks`, `FakeStoreScript.retryMs`). Passes T011. Depends on T024.
- [X] T033 [P] Change `OpenPremium` to `(requestedId?: string) => void` in `packages/core/src/classifiers/picker.ts` and pass the locked ID where `SelectionController`'s callers open the Premium screen; update the comment on `CONSTANT_FREE` in `packages/core/src/classifiers/entitlements.ts` to point to `PremiumController` (kept for tests). Passes T012.
- [X] T034 [P] Add every `premium.*` and `indicator.*` key to `AppMessageKey` in `packages/core/src/i18n/messages.ts` and their English values from contracts/premium-ui.md § Strings to `packages/core/src/i18n/en.ts` (already reviewed under research.md "Delegated reviews"). Passes T013.
- [X] T035 Export every premium module from `packages/core/src/premium/index.ts`; run `npx jest tests/repo/core-boundary.test.ts` to confirm no RN/Expo/Node import in `packages/core/src/premium/` (Principle II). Depends on T024-T032.
- [X] T036 Create `modules/store-billing/` per contracts/store-billing-module.md: `expo-module.config.json` (name `StoreBilling`, android + ios), `index.ts` (`requireNativeModule('StoreBilling')`, the `Native*` types, typed listeners), `mock.ts` (wired as `modules/share-image/mock.ts` is in the `app` Jest project), Android `android/build.gradle` with `implementation "com.android.billingclient:billing:9.2.1"` (A-7; if a needed API moved in 9.x, pin 8.3.0 and record it as an Assumption in research.md), `android/src/main/java/expo/modules/storebilling/StoreBillingModule.kt` (one `BillingClient` on the application context with `enablePendingPurchases(PendingPurchasesParams…enableOneTimeProducts())` and automatic reconnection; `queryPurchasesAsync(INAPP)`, `queryProductDetailsAsync`, `launchBillingFlow` with one pending promise resolved from `PurchasesUpdatedListener` and `onTransaction` / `onPurchaseFailed` events otherwise, `acknowledgePurchase`; response-code mapping of research §2; key from the manifest meta-data, absent → `signatureValid: false`; never rejects) and `PurchaseSignature.kt` (`SHA1withRSA` as native `Security.java`), iOS `ios/StoreBilling.podspec` and `ios/StoreBillingModule.swift` (StoreKit 2: `Product.products`, `product.purchase()` mapping `.success`/`.pending`/`.userCancelled` and errors per research §4, `Transaction.currentEntitlements` + `Transaction.latest(for:)` + `Transaction.unfinished`, a `Transaction.updates` task at module creation emitting `onTransaction` with `revocationDate != nil` → `revoked`, `ownershipType == .familyShared` → `family`, `AppStore.sync()` in `restore()` resolving `{ ok: false }` on any failure, `finish(token)` on the held verified transaction; `listsPending` false). No consume, refund, reset or grant function on either platform (FR-032); no logging of purchase data; no `.so`. Add the module to the `tsconfig`/ESLint includes as `modules/share-image` is. Passes T020 (native code compiles in the CI build lanes, T094).
- [X] T037 Implement `src/adapters/store/real-store.ts` (`createRealStore(native = StoreBilling): StorePort`). Passes T021. Depends on T025, T036.
- [X] T038 [P] Implement `src/adapters/store/entitlement-file.ts` (`FileEntitlementCache implements EntitlementCachePort` over `Paths.document/entitlement.json`, `File.textSync()`, one write chain, `.part` + `move`, `null` deletes). Passes T019. Depends on T028.
- [X] T039 Implement `src/testing/fake-store.ts` (marker `FACEBREAK_FAKE_STORE`; `createStoreSetup(config, real)` → `{ kind, store, packageName, controls }`; `FakeStore implements StorePort` from `parseFakeStoreScript`; the `entitlement` shorthand seeds the cache through the passed `EntitlementCachePort` before the controller is built) and `src/testing-stub/fake-store.ts`; delete `src/testing/test-entitlement.ts`, `src/testing/test-entitlement.test.ts`, `src/testing-stub/test-entitlement.ts`, `src/testing-stub/test-entitlement.test.ts` (A-15; their cases now live in T014/T015). Passes T014, T015. Depends on T032, T037, T038.
- [X] T040 Implement `src/testing/fake-store-controls.tsx` (marker `FACEBREAK_FAKE_STORE_CONTROLS`, hidden buttons and diagnostics) and `src/testing-stub/fake-store-controls.tsx` (renders nothing); replace the `test-entitlement` entry in `scripts/verify/release-guard/surfaces.json` with the `fake-store` entry listing both modules and both markers. Passes T016, T017. Depends on T039.
- [X] T041 [P] Extend `src/adapters/launch-args.ts` with `LaunchConfig.store` (the nine store arguments and the `entitlement` shorthand), wrapping `FakeStoreScriptError` as `LaunchArgumentsError`. Passes T018. Depends on T032.
- [X] T042 Add `withPlayPublicKey(variant)` to `app.config.ts` (a `withAndroidManifest` mod reading `FACEBREAK_PLAY_PUBLIC_KEY`, base64 + ASN.1 SEQUENCE validation, production throws without a valid key, test/development add nothing without it, the value is never echoed). Passes T022.
- [X] T043 Make T023 (`tests/repo/premium-privacy.test.ts`) pass with T036 and T024 in place; fix the code, never the check.
- [X] T044 Run `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest`; all green, including the release guard listing `fake-store`, `testing-stubs`, `core-boundary`, and every 003 test that used `test-entitlement` now going through the fake store with unchanged meaning.

**Checkpoint**: the core decides every entitlement rule with Jest proof; the fake store, the real-store
module and adapter, the cache and the key mod are tested; screens are unchanged.

---

## Phase 3: User Story 1 - Existing buyers are premium automatically (Priority: P1) MVP

**Goal**: on a first launch with no cache, an owned `premium` makes the user premium with no taps;
afterwards the cached status shows from the first frame even offline; an unreachable store on first
launch shows free and retries; an unacknowledged owned purchase is acknowledged.

**Independent Test**: fresh test build, fake store `storeOwned: owned`, fake camera face fixture:
premium indicator within 5 s, Ancestry selectable and running with no purchase or restore tap;
relaunch with `storeQuery: fail` → premium on the first assertion (quickstart §4 rows 1-2).

### Tests (write first, see them fail)

- [X] T045 [P] [US1] Write `src/ui/premium/premium-services.test.ts`: `sharedPremium(config)` returns one `PremiumController` per process built from `createStoreSetup` (fake in test, real stub otherwise), `FileEntitlementCache`, a real clock, a new `sessionId` per process (data-model.md `SessionContext.sessionId`), `retryMs` from `storeRetrySeconds` (data-model.md `SessionContext.retryMs`, A-19) and `expected = { productId: 'premium', packageName }`; it calls `start()` once; `AppState` `active` → `foreground()`, other → `background()`.
- [X] T046 [P] [US1] Extend `src/ui/app-services.test.ts`: `AppServicesDeps.premium` drives the entitlements (`premiumEntitlements(premium, catalogue)`); a status change calls `selection.entitlementsChanged()` so a premium classifier saved earlier comes back once premium arrives (003 FR-035); a cached premium status unlocks Ancestry before any store answer.
- [X] T047 [P] [US1] Write `src/ui/premium/premium-indicator.test.tsx`: renders `premium-indicator` with `premium-indicator-free` / `-pending` / `-premium` on the image and the matching `ic_free` / `ic_premium_pending` / `ic_premium` source; `accessibilityRole="button"`, `accessibilityLabel` = `indicator.<status>`, a 44×44 minimum target; the label updates on a status change with no separate announcement (FR-035); tap → `openPremium()` with no requested classifier (FR-020).
- [X] T048 [P] [US1] Extend `src/ui/live/live-screen.test.tsx` and `src/config/built-features.test.ts`: with `premium-status` in `BUILT_FEATURES` the indicator is in the top start corner in portrait and landscape (002 FR-033, FR-035); a premium cached record shows `premium-indicator-premium` on the first render (SC-002); the fake-store controls render in the diagnostics area in test builds. Update `src/testing/test-catalogue.test.ts` (and add a stub case) so both `test-catalogue` modules build entitlements from the passed status source and return the real `openPremium` in production (contracts/premium-ui.md § Wiring).
- [X] T049 [P] [US1] Extend `tests/repo/e2e-flows.test.ts`: `premium-first-launch.yaml` exists, uses `storeOwned: owned` with `clearState`, asserts `premium-indicator-premium` with a ≤ 5 s timeout and `store-acks` = 1 (US1 AC4, A-25) before any tap on `premium-purchase` or `premium-restore`, selects Ancestry and asserts `live-result`, relaunches without `clearState` with `storeQuery: fail` and asserts premium first, then relaunches with `clearState`, `storeQuery: fail`, `storeRetrySeconds: 2`, asserts `premium-indicator-free`, taps `fake-store-online` and asserts premium; and the new test IDs (`premium-indicator*`, `fake-store-*`, `store-kind`, `store-acks`, `store-queries`, `entitlement-cache`) are known.

### Implementation

- [X] T050 [US1] Implement `src/ui/premium/premium-services.ts` (`sharedPremium`). Passes T045. Depends on T030, T038, T039, T041.
- [X] T051 [US1] Wire the controller in `src/ui/app-services.ts` (`AppServicesDeps.premium`, status change → `selection.entitlementsChanged()`) and in `src/ui/live/live-environment.tsx` (entitlements = `premiumEntitlements(premium, catalogue)`, replacing `createTestEntitlementSource`; render `FakeStoreControls` in diagnostics); make `src/testing/test-catalogue.ts` and `src/testing-stub/test-catalogue.ts` use the passed status source and the real `openPremium` (no more `CONSTANT_FREE` in production). Passes T046 and the wiring part of T048. Depends on T040, T050.
- [X] T052 [US1] Implement `src/ui/premium/PremiumIndicator.tsx`, add `premium-status` to `src/config/built-features.ts`, and render the indicator from `topBarEntries` in `src/ui/live/LiveScreen.tsx` (tap → `openPremium()`; navigation is wired in US2, until then a no-op callback). Passes T047, T048. Depends on T031, T051.
- [X] T053 [US1] Write `e2e/flows/premium-first-launch.yaml` per contracts/test-launch.md (US1 AC1-AC3; AC4 is asserted by `store-acks` = 1 after the first launch, because the fake store's scripted owned purchase starts unacknowledged (research A-25), and by the T008 FR-013/FR-017 cases). Passes T049. Runs in CI (T094).

**Checkpoint**: Play buyers are premium at first launch with no taps, and stay premium offline.

---

## Phase 4: User Story 2 - A free user buys premium (Priority: P1)

**Goal**: indicator → Premium screen (status, description, entertainment line, crown, product card,
price, Purchase, Restore, Back) → Purchase → premium, success message, button disabled with reason,
acknowledged.

**Independent Test**: fake store defaults (not owned, success, `$1.99,USD`); quickstart §4 row 3; at
most 3 taps (SC-004).

### Tests (write first, see them fail)

- [X] T054 [P] [US2] Write `src/ui/premium/premium-screen.test.tsx` per contracts/premium-ui.md § Premium screen: element order and test IDs (`premium-status` + `-free/-pending/-premium/-checking`, `premium-description`, `premium-entertainment` with 003's `framing.entertainment`, `premium-product`, `premium-price`, `premium-purchase`, `premium-purchase-reason`, `premium-restore`, `premium-message` + `premium-message-<outcome>`, `premium-back`); free + product → "$1.99 (USD)", Purchase enabled, no reason, Restore visible (US2 AC1); Purchase tap → `purchase()` once and the button disabled with `premium.disabled.busy` until the answer (US2 AC3, FR-015); success → `premium-status-premium`, `premium-message-success` with success styling, Purchase disabled with `premium.disabled.premium`, Restore hidden (US2 AC2, FR-014); product unavailable → "Unavailable", disabled with `premium.disabled.unavailable`, Restore visible (US2 AC4); a very long price wraps without truncation; the message is a polite live region on Android and announced once on iOS (FR-035); Back and the system back call `router.back()`.
- [X] T055 [P] [US2] Write `src/ui/premium/premium-route.test.tsx` for `app/premium.tsx`: on focus calls `openScreen(from)` with the `from` param (or none); on blur calls `closeScreen()` and, when it returns an ID, `selection.premiumGranted(id)` (FR-028); the screen open triggers a query and a product load (FR-011). Extend `src/ui/main-screen.test.tsx`: the indicator's `openPremium` pushes `/premium`.
- [X] T056 [P] [US2] Extend `tests/repo/e2e-flows.test.ts`: `premium-purchase.yaml` uses the defaults, taps `premium-indicator`, asserts `premium-status-free`, `premium-price` "$1.99 (USD)", `premium-restore`, taps `premium-purchase` (the only tap before the result, SC-004), asserts `premium-status-premium`, `premium-message-success`, the disabled purchase with `premium-purchase-reason`, `store-acks` = 1, goes back and asserts `premium-indicator-premium`.

### Implementation

- [X] T057 [US2] Implement `src/ui/premium/PremiumScreen.tsx` from `premiumScreenView` (SafeAreaView + ScrollView, wrapping text, crown `ic_premium`, styles per outcome tone, FR-021 to FR-023) and render `FakeStoreControls` on it in test builds. Passes T054. Depends on T031, T034, T040.
- [X] T058 [US2] Add the route `app/premium.tsx` and the navigation callback in `app/index.tsx` (`openPremium(id?)` → `router.push('/premium?from=<id>')`); wire it through `src/ui/live/live-environment.tsx` to the indicator. Passes T055. Depends on T051, T057.
- [X] T059 [US2] Write `e2e/flows/premium-purchase.yaml` per contracts/test-launch.md. Passes T056. Runs in CI (T094).

**Checkpoint**: a free user can buy premium from the indicator; MVP for revenue is complete.

---

## Phase 5: User Story 3 - Choosing a locked classifier opens the Premium screen (Priority: P2)

**Goal**: locked Ancestry / Character Flaws open the Premium screen without running and keep the
current selection; buying from there selects the chosen classifier on return (FR-027, FR-028).

**Independent Test**: fake store defaults, Age selected; quickstart §4 row 4.

### Tests (write first, see them fail)

- [X] T060 [P] [US3] Extend `src/ui/app-services.test.ts` and `src/ui/live/classifier-picker.test.tsx`: `choose('character-flaws')` while free calls `openPremium('character-flaws')`, keeps Age, never runs Character Flaws; locked entries carry the crown and the "<name>, premium" label while free or pending (US3 AC1) and none while premium (US3 AC4); premium during the visit + close → `premiumGranted('character-flaws')` selects it (US3 AC3); close without premium → Age stays (US3 AC2).
- [X] T061 [P] [US3] Extend `tests/repo/e2e-flows.test.ts`: `premium-locked-classifier.yaml` steps per contracts/test-launch.md, and `classifiers-premium.yaml` still has the three `entitlement` launches and the two `premium-requests` = 1 assertions, now with a `premium-back` tap after each locked choice (spec behaviour change, not a weakened assertion).

### Implementation

- [X] T062 [US3] Pass the locked ID from `AppServices.choose` to `openPremium(id)` in `src/ui/app-services.ts` and keep the `premium-requests` diagnostics counter. Passes T060. Depends on T033, T058.
- [X] T063 [US3] Write `e2e/flows/premium-locked-classifier.yaml` and update `e2e/flows/classifiers-premium.yaml` (Back after each Premium screen opening). Passes T061. Runs in CI (T094).

**Checkpoint**: the main discovery path works and finishes what the user was trying to do.

---

## Phase 6: User Story 4 - Purchases that don't succeed are explained clearly (Priority: P2)

**Goal**: canceled, declined, error, already owned, verification failed and store unavailable each
show their message and resulting status, with no raw codes and no wrong unlock or acknowledgement.

**Independent Test**: one scripted `storePurchase` outcome per tap; quickstart §4 row 5.

### Tests (write first, see them fail)

- [X] T064 [P] [US4] Extend `src/ui/premium/premium-screen.test.tsx` with one case per outcome (driven through the fake store and controller): `canceled` neutral styling, status free, Purchase enabled (US4 AC1); `declined` and `error` messages, status free, Purchase enabled (AC2, AC3); `already-owned` → premium + `premium-message-already-owned` (AC4, A-20); `unverified` → status free, `premium-message-unverified`, `store-acks` unchanged (AC5, FR-017); `unavailable` message; no rendered text contains a digit-only code; each message replaces the previous one and clears on the next action or on close (FR-016).
- [X] T065 [P] [US4] Extend `tests/repo/e2e-flows.test.ts`: `premium-outcome-canceled.yaml` and `premium-outcome-failures.yaml` per contracts/test-launch.md (every FR-016 non-success outcome, `store-acks` = 0 after `unverified`, the unavailable-product launch asserting "Unavailable", the disabled Purchase with reason and the visible Restore).

### Implementation

- [X] T066 [US4] Finish the outcome styling and message test IDs in `src/ui/premium/PremiumScreen.tsx` (`premium-message-<outcome>` for all eight, tone styles) so T064 passes; any rule gap goes into `packages/core/src/premium/reducer.ts` with a new T008 case first. Passes T064. Depends on T057.
- [X] T067 [US4] Write `e2e/flows/premium-outcome-canceled.yaml` and `e2e/flows/premium-outcome-failures.yaml`. Passes T065. Runs in CI (T094).

**Checkpoint**: every FR-016 outcome is explained and proved.

---

## Phase 7: User Story 5 - Pending purchases resolve later (Priority: P2)

**Goal**: pending shows on the indicator and screen with Purchase disabled; completion makes premium
with no taps and is acknowledged; decline / expiry returns to free with the "didn't go through"
message on whichever screen is showing; pending survives a relaunch with the store unreachable.

**Independent Test**: `storePurchase: pending`; quickstart §4 row 6.

### Tests (write first, see them fail)

- [X] T068 [P] [US5] Write `src/ui/premium/premium-notice-banner.test.tsx`: takes `consumeNotice()` when the screen is focused; `pending-failed` → `premium-notice-pending-failed` with `premium.pending.failed`; `lost` → `premium-notice-lost`, `lost` with `switched` → `premium-notice-lost-switched` with `premium.lost.switched` filled with the localized Age name (A-16); shown for 4 s then removed; announced once politely (FR-035); a notice consumed on one screen is not shown again on the other (A-17).
- [X] T069 [P] [US5] Extend `src/ui/premium/premium-screen.test.tsx` and `src/ui/premium/premium-indicator.test.tsx`: pending → `premium-status-pending`, `premium-message-pending`, Purchase disabled with `premium.disabled.pending`, premium classifiers still locked (US5 AC1, FR-005); `fake-store-pending-completes` → premium and one ack (AC2); `fake-store-pending-declined` with the screen open → `premium-message-pending-failed` and free (AC4).
- [X] T070 [P] [US5] Extend `src/ui/live/live-screen.test.tsx` and `src/ui/still/still-screen.test.tsx`: the notice banner renders on both screens (A-17).
- [X] T071 [P] [US5] Extend `tests/repo/e2e-flows.test.ts`: `premium-pending.yaml` per contracts/test-launch.md (pending → completes → premium with `store-acks` = 1; relaunch → pending → back → `fake-store-pending-declined` → `premium-notice-pending-failed` and `premium-indicator-free`; relaunch with `entitlement: pending`, `storeQuery: fail`, no `clearState` → `premium-indicator-pending`).

### Implementation

- [X] T072 [US5] Implement `src/ui/premium/PremiumNoticeBanner.tsx` (styled like 005's `ShareFailedBanner`) and render it in `src/ui/live/LiveScreen.tsx` and `src/ui/still/StillScreen.tsx` via `app/index.tsx`, `app/still.tsx`, `src/ui/live/live-environment.tsx` and `src/ui/still/still-environment.tsx`. Passes T068, T070. Depends on T030, T051.
- [X] T073 [US5] Make T069 pass in `src/ui/premium/PremiumScreen.tsx` / `PremiumIndicator.tsx` (fix any core gap with a T008 case first). Depends on T057, T072.
- [X] T074 [US5] Write `e2e/flows/premium-pending.yaml`. Passes T071. Runs in CI (T094).

**Checkpoint**: pending purchases resolve with no user action on both platforms' fake store.

---

## Phase 8: User Story 6 - Restore Purchases (Priority: P2)

**Goal**: Restore Purchases reports restored, nothing found, or store unreachable; one request at a
time (FR-014, FR-015).

**Independent Test**: `storeOwned: owned`, `storeQuery: fail`, `storeRestore: found`; quickstart §4 row 7.

### Tests (write first, see them fail)

- [X] T075 [P] [US6] Extend `src/ui/premium/premium-screen.test.tsx`: Restore with `found` → `premium-message-restore-found` and premium (US6 AC1); `none` → `premium-message-restore-none`, status unchanged (AC2); `error` → `premium-message-restore-unreachable`, status unchanged (AC3); a second tap while restoring starts nothing and Restore and Purchase are disabled (AC4); Restore hidden while premium (FR-014).
- [X] T076 [P] [US6] Extend `tests/repo/e2e-flows.test.ts`: `premium-restore.yaml` per contracts/test-launch.md (found, then relaunch `none`, then `error`, each asserting its message ID).

### Implementation

- [X] T077 [US6] Make T075 pass in `src/ui/premium/PremiumScreen.tsx` (restore message IDs and busy state; core gaps via T008 first). Depends on T057.
- [X] T078 [US6] Write `e2e/flows/premium-restore.yaml`. Passes T076. Runs in CI (T094).

**Checkpoint**: the App Store's required restore control works and reports all three results.

---

## Phase 9: User Story 7 - Refunds, revocations and Family Sharing (Priority: P3)

**Goal**: an explicit revocation returns to free at once, clears the cache, falls back to Age with a
camera-screen message; two not-owned sessions downgrade; Family Sharing grants premium.

**Independent Test**: `storeOwned: owned`, then `fake-store-revoke`; `storeOwned: family`;
quickstart §4 rows 8-9.

### Tests (write first, see them fail)

- [X] T079 [P] [US7] Extend `src/ui/app-services.test.ts`: `premium.onLost` → `selection.entitlementLost()` (the saved selection is not overwritten, 003 FR-039) and a `lost` notice with `switched` true only when the selection changed from a premium classifier to Age (FR-010, A-16); a later regain in the same launch restores the saved classifier (003 FR-035).
- [X] T080 [P] [US7] Extend `src/testing/fake-store.test.ts` with an integration case through `PremiumController` and `FileEntitlementCache` (mocked file system): owned → premium → `revoke` → free, `entitlement-cache` = `free` (streak cleared), locked again; `family` → premium with `source: 'family'` (FR-024); `reset` → free and the cache deleted (FR-033); two launches (two controllers, two `sessionId`s) with not-owned answers → free on the second, one → still premium (FR-008).
- [X] T081 [P] [US7] Extend `tests/repo/e2e-flows.test.ts`: `premium-revoke.yaml` per contracts/test-launch.md (premium → choose Ancestry → `fake-store-revoke` → `premium-indicator-free`, `premium-notice-lost-switched`, picker label Age, `classifier-option-ancestry-premium` visible; relaunch with `clearState`, `storeOwned: family` → `premium-indicator-premium`).

### Implementation

- [X] T082 [US7] Wire `premium.onLost` in `src/ui/app-services.ts` (`selection.entitlementLost()`, queue the notice with `switched`) and expose the queue to the notice banner. Passes T079. Depends on T051, T072.
- [X] T083 [US7] Make T080 pass (fake-store revoke/family/reset paths in `src/testing/fake-store.ts`; core gaps via T008 first). Depends on T039.
- [X] T084 [US7] Write `e2e/flows/premium-revoke.yaml`. Passes T081. Runs in CI (T094).

**Checkpoint**: every store-driven change of entitlement is handled and proved.

---

## Phase 10: Polish and cross-cutting concerns

**Purpose**: full gate, CI on both platforms, documentation and the validation log.

- [X] T085 [P] Verify the existing 003/004 flows that use `entitlement` (`classifier-persistence`, `classifiers-parity`, `classifiers-premium`, `still-reclassify`) keep their meaning through the shorthand (A-15): extend `tests/repo/e2e-flows.test.ts` only if a flow needs a new step because of new spec behaviour, and say so.
- [X] T086 Run `npm run verify:fast` and fix every failure (typecheck, lint, Jest core/app/tooling, core boundary, release guard listing `fake-store` present in both test bundles and absent from production (SC-007), `premium-privacy`, `testing-stubs`, `e2e-flows`, `permissions` unchanged with BILLING not blocked). If eight new flows push an e2e job past the budgets pinned by `tests/repo/ci-workflow.test.ts`, split or shard flows within the per-flow budgets and record any budget change as an Assumption in research.md. Never weaken a check.
- [X] T087 [P] Confirm by test that a production config with no `FACEBREAK_PLAY_PUBLIC_KEY` fails prebuild while `expo export` (the release-guard production bundle) does not run mods (A-12); record the result in research.md "Validation log". No CI job needs the key.
- [X] T088 [P] Update `README.md`: the Premium screen and indicator, the store launch arguments and fake-store controls, `FACEBREAK_PLAY_PUBLIC_KEY` (release builds only, never committed), and the maintainer's pre-release steps (create the iOS `premium` product with Family Sharing on, set the key in the release build environment, quickstart §5 spot checks).
- [X] T089 [P] Complete `specs/006-premium-purchase-restore/research.md`: Validation log (SC-001 to SC-007 status: SC-001/SC-005/SC-006 need real stores and are maintainer spot checks, quickstart §5; SC-002/SC-003/SC-004/SC-007 from tests and flows), the Play Billing version actually used (A-7), and any new Assumption made during implementation.
- [X] T090 Walk [quickstart.md](quickstart.md) §2 and §4 and tick each row against a passing test or flow; any row without one becomes a new task in this file.
- [X] T091 Confirm research A-27 still holds: FR-029 (Settings entry) is delivered by 007, which calls the same `openPremium()`; 006 guarantees the `/premium` route and callback exist (T058, covered by T055).
- [X] T092 [P] Map each SC-003 case (eight outcomes, pending completed, pending declined, revocation, restore found/none/error) to its Jest case (T008/T064/T069/T075/T080) and Maestro flow in research.md "Validation log"; a missing pairing becomes a new task.
- [X] T093 Confirm `git status` shows no `*.tflite`, fixture image, key or `.env*` file staged (Principle VI).
- [x] T094 (pipeline CI stage; not run in the implement stage unless the branch is already pushed) CI on both platforms: `gate` with the Android and iOS test builds compiling `modules/store-billing` (Play Billing, StoreKit 2), the 16 KB check, release guard, `permissions`, unchanged goldens, and `e2e-android` / `e2e-ios` with the eight `premium-*` flows plus every 001-005 flow; one watcher polling no more often than every 2 minutes. Fix code, never weaken a check. Record the run in research.md "Validation log". — Done: run 50536126664 on 275101b, `gate` PASS. Android: both shards and the 16 KB lane passed (one flaky retry). iOS: the test build compiled `modules/store-billing`; golden and e2e failed only on simulator install/launch timeouts (failure kind `infra`, a gate warning), so iOS e2e for the premium flows is not yet measured (A-44).

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; blocks every story.
- **US1 (Phase 3)**: depends on Foundational. It wires the controller and the indicator that every
  later story's flow asserts.
- **US2 (Phase 4)**: depends on US1 (T051, T052) for the indicator entry point; creates the Premium
  screen and route used by US3-US7.
- **US3, US4, US6 (Phases 5, 6, 8)**: depend on US2 (T057, T058); independent of each other.
- **US5 (Phase 7)**: depends on US2; creates the notice banner US7 reuses.
- **US7 (Phase 9)**: depends on US2 and T072 (notice banner).
- **Polish (Phase 10)**: after all stories; T088 and T091 can start any time after Foundational.

### Within each story

- Tests first (must fail), then wiring and UI, then the Maestro flow.
- `packages/core/src/premium/reducer.test.ts` / `reducer.ts`: any rule gap found in a story phase
  gets a T008 case first, then the reducer fix.
- `tests/repo/e2e-flows.test.ts`: T049 → T056 → T061 → T065 → T071 → T076 → T081 → T085.
- `src/ui/premium/premium-screen.test.tsx`: T054 → T064 → T069 → T075.
- `src/ui/premium/PremiumScreen.tsx`: T057 → T066 → T073 → T077.
- `src/ui/app-services.ts` (+ test): T046/T051 → T060/T062 → T079/T082.
- `src/ui/live/LiveScreen.tsx`: T052 → T072.
- `src/ui/live/live-environment.tsx`: T051 → T058 → T072.
- `src/testing/fake-store.ts` (+ test): T014/T039 → T080/T083.
- `scripts/verify/release-guard/surfaces.json` (+ test): T017 → T040.
- `specs/006-premium-purchase-restore/research.md`: T087 → T089 → T091 → T092 → T094.

### Parallel opportunities

- Phase 2 tests T004-T023 together; core implementations T024, T025, T027, T028, T032-T034 together,
  then T026 → T029 → T030/T031 → T035; T036 (native module) and T042 (key mod) in parallel with all
  core work; T038 and T041 in parallel.
- Per story, the `[P]` test tasks together.
- US3, US4 and US6 in parallel once US2 is done; US5 in parallel with them.

## Parallel example: Phase 2

```text
Task: T004 constants.test.ts   Task: T005 verify.test.ts      Task: T006 outcomes.test.ts
Task: T007 record.test.ts      Task: T008 reducer.test.ts     Task: T009 controller.test.ts
Task: T010 views.test.ts       Task: T011 fake-script.test.ts Task: T014-T023 adapter/module/repo tests
then
Task: T024 constants  Task: T025 store-port  Task: T027 outcomes  Task: T028 record
Task: T032 fake-script  Task: T033 OpenPremium  Task: T034 strings  Task: T036 modules/store-billing
Task: T042 withPlayPublicKey
then T026 → T029 → T030/T031 → T035; T037/T038/T041 → T039 → T040 → T043 → T044
```

## Parallel example: User Story 1

```text
Task: T045 premium-services test  Task: T046 app-services test  Task: T047 indicator test
Task: T048 live-screen / built-features test  Task: T049 e2e-flows check
then T050 → T051 → T052 → T053 premium-first-launch.yaml
```

## Implementation strategy

### MVP first (User Story 1)

Phases 1-3 give the migration guarantee the constitution requires: Play buyers are premium on first
launch with no taps and stay premium offline. Stop and validate: `npm run verify:fast` and
`premium-first-launch.yaml` in CI.

### Incremental delivery

1. US1 → existing buyers premium automatically (MVP).
2. US2 → Premium screen and purchase (revenue).
3. US3 → locked classifier opens the Premium screen and returns to it.
4. US4 → every failed outcome explained.
5. US5 → pending purchases and the camera-screen notice.
6. US6 → Restore Purchases.
7. US7 → revocations, two-session downgrade, Family Sharing.
8. Polish → full verify, CI on both platforms, docs, validation log.

## Notes

- Never weaken, skip or delete a test or check to make it pass; fix the code, or state explicitly why
  a test is wrong per the spec. Removing the `test-entitlement` surface and tests is a design change
  (A-15) whose cases move to the fake store's tests.
- No Play public key, keystore, store credential, model file or fixture image is committed; tests that
  need a key generate a synthetic one at run time.
- Real Play and App Store purchases are never used in automation; quickstart §5 spot checks are the
  maintainer's before each store release and are not blockers for this feature.
- The native repository is only read (icons in T002 are copied, not changed).
