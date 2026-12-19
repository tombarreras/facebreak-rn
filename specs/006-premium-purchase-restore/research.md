# Research: Premium Purchase & Restore

Phase 0 of the plan. Decisions are numbered §1 to §14. Assumptions recorded during clarify keep
their names (A1 to A5); plan-stage assumptions are A-6 onwards. Nothing in the Technical Context of
[plan.md](plan.md) is left as NEEDS CLARIFICATION.

Sources read: spec.md; specs/native-app-inventory.md §1, §2, §5; native `BillingHandler.kt`,
`Premium.kt`, `Security.java`, `PremiumStatus.kt`, `PremiumStatusActivity.kt`,
`activity_premium_status.xml`, `strings.xml` (premium and message strings), `app/build.gradle`
(Play Billing 8.0.0, `BASE64_ENCODED_PUBLIC_KEY` from `local.properties`); the 002, 003, 004 and 005
plans, research and contracts; the current code (`packages/core/src/classifiers/entitlements.ts`,
`picker.ts`, `preferences/selection.ts`, `live/screen-state.ts` top bar, `i18n/messages.ts`;
`src/ui/app-services.ts`, `src/ui/live/*`, `src/ui/still/use-still-session.ts`;
`src/testing/test-entitlement.ts`, `test-catalogue.ts` and their stubs; `src/adapters/launch-args.ts`,
`storage/file-preferences.ts`; `app.config.ts`; `metro.config.js`; the release guard and its
`surfaces.json`; the `permissions` check); `expo-file-system` 58.0.14 type declarations (`textSync`,
`move`); Google Maven metadata for `com.android.billingclient:billing`; npm metadata for `expo-iap`
6.7.4 and `react-native-iap` 17.6.3.

## Assumptions

Recorded during the unattended clarify stage (2026-12-19). Each is also in spec.md under
Clarifications, Session 2026-12-19.

- **A1 - App session (FR-008)**: one process launch (cold start). Not-owned answers within one
  launch count once; an owned answer resets the count. Source: native `BillingHandler`, which
  never removes premium on an empty refresh within a process lifetime.
- **A2 - Unverified owned purchase**: treated as not owned. It never grants premium, is never
  acknowledged, and counts towards the FR-008 downgrade rule. Source: native
  `refreshInAppPurchases` filters out purchases whose signature check fails.
- **A3 - Pending declined while off the Premium screen**: the "didn't go through" message is
  shown once, on the camera screen in the same way as the FR-010 downgrade message. Source: native
  shows its "payment declined" toast on whatever screen is open.
- **A4 - No cache expiry**: the cached entitlement never expires on its own; only store answers
  and revocations change it. Source: constitution (existing buyers must keep premium) and FR-007.
- **A5 - Store failure grouping (FR-016)**: "store unavailable" when purchases can't be made at
  all (billing unavailable or unsupported, restricted device, product not in storefront);
  "declined" only for an explicit payment failure; everything else is "error". Source: the
  clarify skill's recommended option (native logged these without a message).

Plan-stage assumptions (2026-12-19, unattended plan stage):

- **A-6 A local Expo module, not an IAP library** (§1). The store adapters are a fourth local
  module, `modules/store-billing`, over Play Billing and StoreKit 2. `expo-iap` and
  `react-native-iap` ship optional verification against a hosted non-store service and other stores'
  code paths, which FR-003 and the constitution's network rule forbid in the binary even if unused,
  and they hide the response codes FR-016 needs to group.
- **A-7 Play Billing Library 9.2.1** (§2), the newest stable release on Google Maven (native used
  8.0.0). If an API this plan uses has moved in 9.x, the implement stage pins the newest 8.x
  (8.3.0) instead and records it here; nothing outside the Kotlin file changes.
- **A-8 Android refunds have no push** (§3). Play does not notify an app of a refund or a
  revocation; a refunded purchase just stops being listed. On Android, refunds are therefore
  handled by the FR-008 two-session rule. Explicit revocation (US7 AC1) comes from iOS
  (`revocationDate`, Family Sharing stopped) and from the fake store.
- **A-9 iOS pending resolves by transaction or after 24 hours** (§4). StoreKit 2 never lists a
  pending (Ask to Buy) purchase and never reports a decline. On a store that cannot list pending
  purchases, a not-owned answer does not end pending until 24 hours after it began, which is when
  Apple expires an Ask to Buy request; then it becomes free with the "didn't go through" message
  (FR-009 "expired"). An approved request arrives as a verified transaction and becomes premium.
  Android lists pending purchases, so there a successful query without it ends pending at once
  (native parity).
- **A-10 The cache file is separate and read synchronously** (§6). `entitlement.json` in the
  document directory, read with `File.textSync()` while the main screen's environment is built, so
  the first frame already has the cached status (FR-006, SC-002). It is not stored in
  `preferences.json`, whose reads are asynchronous and which 007 owns.
- **A-11 Acknowledge after the write settles** (§7). FR-017 says "only after the entitlement has
  been recorded". The controller awaits the cache write and then acknowledges even if the write
  failed: a failed write is a local I/O problem, and an unacknowledged Play purchase is refunded
  automatically after three days, which would cost the user their purchase.
- **A-12 The Play public key goes into the Android manifest at prebuild** (§8). `app.config.ts`
  adds a `<meta-data>` entry from the `FACEBREAK_PLAY_PUBLIC_KEY` environment variable in a config
  plugin mod. The mod throws for the production variant when the variable is missing or not a valid
  base64 RSA key, so `expo prebuild` (and therefore every production build) fails, while
  `expo export` (the release guard's production bundle, which never runs mods) is unaffected. Test
  and development builds may omit it: with no key every real-store Android purchase is reported as
  unverified, which never grants premium.
- **A-13 Package and product checks in the core** (§5). Kotlin checks only the RSA signature
  (`SHA1withRSA`, as native `Security.java`). The core parses the signed JSON and checks the product
  ID, the package name (passed in from the module's `packageName`) and the purchase state, so those
  rules have Jest tests.
- **A-14 Test builds use the fake store by default** (§10). `store` launch argument: `fake` (default
  in the test variant) or `real` (default in the development variant). Production always uses the
  real store; the fake is stubbed out.
- **A-15 `entitlement` stays as a shorthand** (§10). 003's `entitlement=free|pending|premium` now
  scripts the fake store and seeds the cache to match (`free` clears it), so existing flows
  (`classifiers-premium`, `classifier-persistence`, `classifiers-parity`, `still-reclassify`) keep
  their meaning, including a relaunch with `entitlement: free` and no `clearState`. The 003
  `test-entitlement` surface is replaced by the `fake-store` surface; its tests move to the fake
  store's tests, which cover the same cases plus 006's.
- **A-16 The downgrade message names Age only when it switched** (§9). Losing premium always shows
  one brief message on the camera screen ("Premium is no longer active…"). When a premium classifier
  was selected, the message also says FaceBreak switched to Age (FR-010). Both are announced once,
  politely (FR-035).
- **A-17 Main-screen notices show on live or still, once** (§9). The camera-screen messages (FR-009
  pending failed, FR-010 lost) are queued in the controller and consumed by the first of the live or
  still screen to be focused, so a user on the still screen also sees why their classifier changed.
  When the Premium screen is open, the pending-failed message is its outcome message instead.
- **A-18 Native premium icons are reused** (§11). `ic_free`, `ic_premium` and `ic_premium_pending`
  from the native app (mdpi→@1x, xhdpi→@2x, xxhdpi→@3x) become `assets/images/premium/`. The
  crown on the product card is `ic_premium`, as native. They are the maintainer's own artwork.
- **A-19 Retry interval is a test argument** (§10). The 60-second retry (FR-012) is a constant in
  production; test builds may shorten it with `storeRetrySeconds` so US1 AC3 runs in a Maestro
  budget.
- **A-20 "Already owned" is confirmed by a query** (§7). An already-owned purchase result starts an
  owned query. A verified owned `premium` gives premium and the "already own, restored" message; any
  other answer gives the "error" message, because the store contradicted itself.
- **A-21 Product details retry** (§7). Product details are loaded at launch and each time the
  Premium screen opens, and every 60 s while the Premium screen is open without them (native retried
  every 60 s too). Without them, Purchase is disabled with the "unavailable" reason; Restore stays.
- **A-22 Queries continue while premium** (§7). The FR-011 query schedule applies to every
  status, including premium (native queried on resume only while free); otherwise refunds and account
  changes would never be seen on Android.
- **A-23 Product name and description are the app's** (D4). `premium.product.name` and
  `premium.product.description`; the store's own title is never shown.
- **A-24 Restore on iOS calls `AppStore.sync()`** (§4). Apple requires the restore control to sync
  with the App Store, which may ask the user to sign in; on Android, Restore is an owned-purchase
  query.

Task-stage assumptions (2026-12-19, unattended tasks stage):

- **A-25 The fake store's owned purchase starts unacknowledged**. `storeOwned: owned` and `family`
  script a purchase with `acknowledged: false`, like a native purchase that was never acknowledged
  (spec Edge Cases "Native upgrade with an unacknowledged purchase"). The first launch therefore
  acknowledges it, and `premium-first-launch.yaml` asserts `store-acks` = 1, which proves US1 AC4 in
  Maestro as well as in Jest. A successful `finish` marks it acknowledged, so later queries do not
  acknowledge it again.
- **A-26 Native icons are copied at mdpi, xhdpi and xxhdpi**. The native `drawable-{mdpi,xhdpi,xxhdpi}`
  PNGs of `ic_free`, `ic_premium` and `ic_premium_pending` become @1x, @2x and @3x in
  `assets/images/premium/` (A-18); hdpi and xxxhdpi are not needed by React Native's density
  selection.
- **A-27 FR-029 is wired by 007**. 006 provides the `/premium` route and the `openPremium()`
  callback; the Settings row that calls it is built in 007, which owns the Settings screen.

Implement-stage assumptions (2026-12-19, unattended implement stage):

- **A-28 Message test IDs**. The screen message IDs are `success`, `pending`, `canceled`,
  `declined`, `error`, `already-owned`, `unverified` (the `verification-failed` outcome),
  `unavailable`, `restore-found`, `restore-none`, `restore-unreachable` and `pending-failed`; each
  renders as `premium-message-<id>` inside `premium-message`.
- **A-29 `switched` is decided by the app services**. The reducer's `lost` notice carries no
  selection knowledge; `AppServices` calls `selection.entitlementLost()` on `onLost` and reports
  `switched` when the selection moved from a now-locked premium classifier to Age (A-16).
- **A-30 The selection regains a lost classifier**. `SelectionController.entitlementLost()` keeps
  the classifier it replaced; a regain in the same launch (restore, a new purchase) selects it again,
  and any user choice forgets it (003 FR-035).
- **A-31 `LaunchConfig.store` is present only when a store argument or `entitlement` is set**.
  Otherwise the build's default store runs with the default script (A-14).
- **A-32 Fake store details**. `already-owned` marks the fake ownership owned and acknowledged, so
  the confirming query (A-20) finds it; a scripted `fail` query answers `network`; `reset` (FR-033)
  deletes the file and emits a revocation, and for 1 s after it every cache write is a delete, so the
  controller's own "free" write cannot recreate the file (`entitlement-cache` reads `none`).
- **A-33 Play Billing 9.2.1 kept** (A-7). Checked against the 9.2.1 AAR with `javap`:
  `enablePendingPurchases(PendingPurchasesParams)`, `enableAutoServiceReconnection()`,
  `queryProductDetailsAsync` with `QueryProductDetailsResult.getProductDetailsList()`,
  `getOneTimePurchaseOfferDetails()` and `BillingResult.getOnPurchasesUpdatedSubResponseCode()` all
  exist, so no fallback to 8.3.0 was needed. A failure already returned by `launchBillingFlow`
  suppresses the duplicate `onPurchaseFailed` that the listener would otherwise send.
- **A-34 A query in flight cancels the retry timer**; it is set again from the query's result.
- **A-35 The indicator overlays the preview's top start corner** rather than adding a top-bar row,
  so the preview size, the result placement and the goldens do not change (002 FR-033). The status
  image (`premium-indicator-<status>`) is a sibling of the button, not its child: iOS exposes no
  element inside an accessible button to XCUITest (003 A-24), and the flows assert the state by it.
- **A-36 The Premium screen's message and Back sit in a footer** below the scrolling content, in
  the contract's order, so they stay on screen on small devices; the fake-store controls sit above
  the content in test builds and never cover a control. Flows scroll to the status line and the
  buttons (`scrollUntilVisible`) instead of assuming a screen height.
- **A-37 Test controls on the live screen** are rendered in their own `box-none` container at the
  top end of the preview, because 002's diagnostics container ignores touches.
- **A-38 The camera-screen notice sits at the top of the preview** (below the indicator), so it
  never overlaps 005's share failure banner at the bottom.
- **A-39 One controller per process, created with the app services**. `sharedAppServices` creates
  it on first use (live or still screen, or the Premium route); `AppState` `active` is foreground,
  every other state is background (FR-007).
- **A-40 Existing flows that choose a locked classifier press Back** (T085). Since 006 the premium
  entry point opens the Premium screen, so `classifiers-premium` and `still-reclassify` tap
  `premium-back` before asserting `premium-requests` = 1 (same assertions, new behaviour);
  `classifier-persistence` and `classifiers-parity` need no change (their `entitlement` launches
  mean the same through the shorthand, A-15). CI (PR #12, run 50520496476) showed 002's
  `live-controls` also chooses a locked classifier (the test catalogue's `test-locked`), so it now
  waits for `premium-status-free` and taps `premium-back` before the same `premium-requests` = 1
  assertion. `premium-purchase` scrolls to `premium-purchase-reason` before asserting it: on the CI
  emulator the footer success message pushes the reason below the fold (A-36).
- **A-41 Tests changed because the spec changed** (none weakened):
  `src/testing/test-catalogue.test.ts` (the production stub now follows the passed status and
  returns the real entry point, contracts/premium-ui.md § Wiring), `src/config/built-features.test.ts`
  (`premium-status` is built), `src/config/app-config.test.ts` (the debuggable check now runs the
  manifest mods because the key mod applies to every variant), and the 003 `test-entitlement` tests,
  moved to `src/testing/fake-store.test.ts` (A-15).
- **A-42 CI time** (T086). The eight flows add roughly 8 to 10 minutes to the iOS lane and half of
  that to each Android shard; this could not be measured here (no device on the implement host). If
  a lane passes its pinned budget, the CI stage shards or splits the flows and records the change.
- **A-43 Review fixes** (review stage, 2026-12-19):
  - `StoreBillingModule.withClient` now decides "ready now" or "queue a waiter and connect" once,
    inside the lock. Before, it re-read `isReady` after the lock; if the client had reconnected by
    itself (`enableAutoServiceReconnection`) in between, it ran `ready` directly, left its waiter
    queued and `connecting` stuck at true, so later purchase, restore, finish and loadProduct calls
    could hang or resolve twice. The module has no JVM unit-test harness (Play Billing classes are
    final and need a device), so the fix is proven by inspection and by the device flows that drive
    the real store path in release smoke tests; no new Kotlin test framework was added for one line.
  - `premium-outcome-failures.yaml` now drives the FR-016 "store unavailable" purchase outcome
    (`storePurchase: declined,error,unavailable,already-owned`, asserting
    `premium-message-unavailable` with the status still free). The unavailable-product relaunch
    stays, as US2 AC4 coverage; it never was the purchase outcome.
  - `tests/repo/e2e-flows.test.ts` now requires the four outcome taps in that order, the
    unavailable message and the free status between it and already-owned (the flow was changed, so
    the structural check was tightened, not loosened).
  - The FR-011 screen test now installs its spies after `premium.start()` settles and before the
    screen renders, and asserts that opening the screen calls `queryOwned` and `loadProduct` once
    each (the old spies were installed after the fact and could not fail).

- **A-44 CI fixes after the PR was marked ready** (run 50531580166, head 531c386):
  - iOS did not compile: `'Transaction' is ambiguous for type lookup` in
    `modules/store-billing/ios/StoreBillingModule.swift`, because another imported module also
    declares a `Transaction`. The StoreKit types are now written `StoreKit.Transaction` and
    `StoreKit.Product`. The draft-PR runs skipped iOS, so this was the module's first iOS build.
  - Android shard 1 was cancelled at 30 minutes: from the second flow on, a "Pixel Launcher isn't
    responding" dialog covered the app in every attempt. 010 A-44 already sets
    `hide_error_dialogs`, but the system reads it only at boot or on a configuration change, so on
    a running emulator it had no effect. The Android e2e driver now follows the setting with a
    night-mode round trip (a configuration change; the original mode is restored) and logs
    `mShowDialogs`. A test-harness fix; no check was weakened.

## §1 Store library

**Decision**: a local Expo module `modules/store-billing` (Kotlin over Play Billing, Swift over
StoreKit 2) with one small JS API (contracts/store-billing-module.md), wrapped by a core
`StorePort` (contracts/premium-core.md). No npm IAP dependency.

**Rationale**:
- FR-003 and the constitution allow network access only to the stores' purchase APIs. `expo-iap`
  6.7.4 and `react-native-iap` 17.6.3 bundle OpenIAP's optional hosted verification and other
  stores (Amazon, Horizon) as peer paths. Proving that unused code never calls out is harder than not
  shipping it.
- FR-016 needs Play response codes and the declined sub-response, and FR-018 needs the raw signed
  JSON and signature on Android and the StoreKit 2 `VerificationResult` on iOS. The libraries
  normalise or drop some of these.
- The project already has three local modules (`face-detector`, `still-image`, `share-image`) with
  mocks and CI builds; a fourth follows the same pattern. `react-native-iap` also pins
  `react-native-nitro-modules` (>= 0.36.5), which vision-camera already pins at 0.37.2; avoiding a
  second consumer avoids version coupling.
- Neither Play Billing nor StoreKit adds a `.so`, so the 16 KB check is unaffected.

**Alternatives considered**: `expo-iap` (above); `react-native-iap` (above, plus Nitro coupling);
RevenueCat `react-native-purchases` (a non-store backend: forbidden by FR-003).

## §2 Android: Play Billing

**Decision**: `com.android.billingclient:billing:9.2.1` (A-7) in `modules/store-billing/android`.
- `BillingClient` with `enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())`
  (FR-026) and automatic service reconnection; one client per process.
- Query: `queryPurchasesAsync(INAPP)`; product: `queryProductDetailsAsync` for `premium`
  (`oneTimePurchaseOfferDetails.formattedPrice` and `priceCurrencyCode`).
- Purchase: `launchBillingFlow`; results arrive in `PurchasesUpdatedListener` and are returned to the
  JS promise of the pending `purchase()` call, or emitted as `purchasesUpdated` when no call is
  waiting (a pending purchase completing later, FR-011).
- Each purchase is reported with `originalJson`, `signature`, `signatureValid` (RSA check against the
  manifest key, A-12, A-13), `purchaseState`, `isAcknowledged` and `purchaseToken`.
- Acknowledge: `acknowledgePurchase(token)`. No consume call exists in the module (FR-032).
- Response code mapping (FR-016, A5): `USER_CANCELED` → canceled; `ITEM_ALREADY_OWNED` →
  already-owned; `BILLING_UNAVAILABLE`, `FEATURE_NOT_SUPPORTED`, `ITEM_UNAVAILABLE` → unavailable;
  an error whose sub-response is `PAYMENT_DECLINED_DUE_TO_INSUFFICIENT_FUNDS` → declined; everything
  else (`ERROR`, `NETWORK_ERROR`, `SERVICE_DISCONNECTED`, `SERVICE_UNAVAILABLE`, `DEVELOPER_ERROR`,
  unknown) → error. The module returns a `StoreFailure` code; the core does the grouping.

**Alternatives considered**: keep 8.0.0 as native (older; Play's deprecation window forces an update
within this app's life anyway); verify signatures in TypeScript (needs an RSA implementation in the
core; `java.security` is the standard, audited path and matches native).

## §3 Android refunds and revocation

**Decision**: no explicit revocation on Android (A-8). A refunded or revoked purchase disappears
from `queryPurchasesAsync`; the core's FR-008 rule removes premium after two sessions in a row.
Voided-purchase notifications exist only server-side (Real-time Developer Notifications), which FR-003
rules out.

## §4 iOS: StoreKit 2

**Decision**: StoreKit 2 in `modules/store-billing/ios` (Expo 58's minimum is iOS 16.4, StoreKit 2
needs 15).
- Product: `Product.products(for: ["premium"])` → `displayPrice` and
  `priceFormatStyle.currencyCode`.
- Purchase: `product.purchase()` → `.success(VerificationResult)`, `.userCancelled`, `.pending` (Ask to
  Buy, FR-025). Errors: `Product.PurchaseError.purchaseNotAllowed`, `.productUnavailable`,
  `StoreKitError.notAvailableInStorefront` → unavailable; `StoreKitError.networkError`, `.systemError`,
  `.unknown` and the rest → error. iOS has no explicit "declined" result; that outcome comes only from
  Android and the fake.
- Query: `Transaction.currentEntitlements` filtered to `premium`, plus `Transaction.latest(for:)` to
  report a `revocationDate` that happened while the app was closed as an explicit revocation.
- Updates: a `Transaction.updates` task started at module load; also `Transaction.unfinished` at
  connect, so a transaction interrupted by a crash is handled at next launch (spec Edge Cases).
- Verification (FR-018): `.verified` → `platformVerified: true`; `.unverified` → `false`. No key.
- Family Sharing (FR-024): `ownershipType == .familyShared` → source `family`; a revocation when
  sharing stops arrives through `Transaction.updates` with `revocationDate`.
- Finish: `transaction.finish()` after the core says so (FR-017).
- Restore (A-24): `AppStore.sync()` then the query.
- Pending cannot be listed (A-9): the module reports `capabilities.listsPending = false`.

**Alternatives considered**: StoreKit 1 (`SKPaymentQueue`; deprecated, needs receipt parsing to
verify, which means a key or a server).

## §5 Verification (FR-018, FR-019)

**Decision**: the module reports facts, the core decides (`verifyPurchase` in
contracts/premium-core.md):
- Android: verified when `signatureValid` and the signed JSON's `packageName` equals the module's
  `packageName`, its product ID (`productId` or `productIds[]`) is `premium`, and its `purchaseState`
  agrees with the reported state (0 purchased, 4 pending).
- iOS: verified when `platformVerified` and `productId` is `premium`.
- The fake reports a verification flag directly, scripted by `unverified`.

Trade-off as in spec D6: bypassable on a rooted or jailbroken device; acceptable.

## §6 Entitlement cache (FR-006)

**Decision**: `entitlement.json` in `Paths.document`, `{ "version": 1, ... }` with the fields of
data-model.md § EntitlementRecord. Read once, synchronously (A-10); unreadable, missing or malformed
→ no record (first-launch behaviour, spec Edge Cases "cleared app data"). Writes go through one
serialized chain, written to `entitlement.json.part` and moved over the old file so a crash never
leaves half a record. Tamper resistance is not a goal (D6 trade-off).

## §7 The entitlement controller

**Decision**: a pure reducer `entitlementReducer(state, event, ctx) → { state, effects }` (status,
streak, pending, busy, outcome message, notices, next query time) and a thin `PremiumController`
class in the core that owns the reducer state, runs effects against the `StorePort`, the cache port
and a clock/timer port, and notifies subscribers. Same shape as 005's `shareReducer` and 003's
`SelectionController`. Effects: `persist`, `acknowledge(token)`, `query(reason)`, `loadProduct`,
`purchase`, `restore`, `scheduleQuery(atMs)`, `notice`. Timers only run in the foreground (FR-012).

**Rationale**: every rule in FR-004 to FR-012 is then a table of reducer cases in Jest
(FR-034), and the adapters only translate.

## §8 Play public key (FR-019)

**Decision**: A-12. Environment variable `FACEBREAK_PLAY_PUBLIC_KEY` (base64 X.509 RSA public key as
shown in Play Console). Manifest meta-data name
`com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY`. Validated in the mod (base64, decodes to an
ASN.1 SEQUENCE). The key is public, never logged as secret, but kept out of the repository by
FR-019; it lives in the release build service's environment (maintainer action before the first
Play release, not needed for any CI job).

**Alternatives considered**: `BuildConfig` field via Gradle (needs a Gradle mod for the app module;
the manifest is simpler and already modified by `app.config.ts`); JS `extra` (would put the key into
the JS bundle and let the JS side choose the key).

## §9 Locked classifier, return and downgrade (FR-010, FR-027, FR-028)

**Decision**:
- `OpenPremium` gains the requested classifier: `(requestedId?: string) => void`. `AppServices.choose`
  passes the locked ID; the indicator and Settings (007) pass none.
- `PremiumController.open(requestedId)` records it; `close()` returns it if the status became premium
  during the visit; the route calls `selection.premiumGranted(id)` (003 already added it).
- On premium → free, the controller emits `lost`; `AppServices` calls `selection.entitlementLost()`
  (003, does not overwrite the saved selection) and queues the notice with `switched` set when the
  selection changed (A-16, A-17). A later regain calls `selection.entitlementsChanged()`, which
  restores the saved premium classifier (003 FR-035).

## §10 Fake store and test launch arguments (FR-030 to FR-033)

**Decision**: `src/testing/fake-store.ts` (marker `FACEBREAK_FAKE_STORE`) implements `StorePort`
from a `FakeStoreScript` parsed in the core (`parseFakeStoreScript`, like 004's
`parseImageScript`). Its hidden controls (`src/testing/fake-store-controls.tsx`) fire the later events
and `reset to free`. Production gets stubs that return the real store and render nothing. Arguments
and test IDs: contracts/test-launch.md.

## §11 UI

**Decision**:
- Route `app/premium.tsx` (expo-router Stack push), so the live camera is released while it is open
  (002 FR-036, existing focus handling). Query on open (FR-011).
- Indicator `src/ui/premium/PremiumIndicator.tsx` in the live screen's top start corner (002 FR-033),
  through `topBarEntries` with `premium-status` added to `BUILT_FEATURES`. 44×44 touch target, icon
  from A-18, accessible label per status.
- Premium screen `src/ui/premium/PremiumScreen.tsx`: content of FR-021 in a scroll view, wrapping
  text (long prices, RTL from 008); the outcome message in a live region (FR-035, 002 FR-042).
- Notice banner `src/ui/premium/PremiumNoticeBanner.tsx` on the live and still screens (A-17), styled
  like 005's `ShareFailedBanner`.

## §12 Release guard and privacy checks (FR-032, SC-007)

**Decision**:
- Surface `fake-store` (`fake-store.ts`, `fake-store-controls.tsx`) replaces `test-entitlement`.
- New repo test `tests/repo/premium-privacy.test.ts`: the store module's native sources contain no
  consume or reset call (`consumeAsync`, `consumePurchase`, StoreKit test APIs); no IAP npm package
  is a dependency; the only `premium` product ID constant is in the core; no `FACEBREAK_PLAY_PUBLIC_KEY`
  value is committed (a base64 RSA key pattern in tracked files fails).
- `app-config` test: the production prebuild mod throws without a key; test and development do not.

## §13 Maestro flows (FR-034, SC-003)

**Decision**: eight flows: one per user story, with US4 split into a cancel flow and a failures flow,
so every FR-016 outcome, pending completed / declined, revocation and the three restore results
have a flow (SC-003). List and assertions in contracts/test-launch.md. Each flow uses the fake camera
and the fake store only. The android job's two shards absorb the added time (about 1 min per flow).

## §14 Performance

- Cache read: one small synchronous file read (< 5 ms) before the first frame.
- The 5-second "indicator shows premium after the store replies" (US1 AC1) is one reducer step and a
  React update; Maestro asserts it within 5 s of the fake store's scripted reply.
- No per-frame work is added to the camera pipeline.

## Validation log

- 2026-12-19, implement stage (Windows host, no device): `npx tsc -b`, `npx eslint . --max-warnings 0`
  and `npx jest` green; `npm run verify:fast` PASS (typecheck, lint, core-boundary, unit,
  release-guard, golden-preflight; `secrets` not run, gitleaks is not installed here). The release
  guard lists `fake-store` (both markers) as present in the Android and iOS test bundles and absent
  from production (SC-007).
- A-12 / T087: `src/config/app-config.test.ts` runs the production manifest mods without
  `FACEBREAK_PLAY_PUBLIC_KEY` and gets "FACEBREAK_PLAY_PUBLIC_KEY is required for production builds
  (006 FR-019)", while evaluating the production config (what `expo export` does for the release
  guard bundle) does not throw. No CI job needs the key.
- A-7: Play Billing **9.2.1** is the version used (A-33).
- Success criteria: SC-002, SC-003, SC-004 and SC-007 are covered by Jest and the Maestro flows
  (below; the flows run in the CI stage, T094). SC-001, SC-005 and SC-006 need real stores and are
  the maintainer's spot checks (quickstart §5).
- SC-003 mapping (T092), each case with its Jest case and its flow:

  | Case | Jest | Maestro |
  |---|---|---|
  | success | `reducer.test.ts` purchase cases; `premium-screen.test.tsx` "Purchase: one store call…" | `premium-purchase` |
  | pending | `reducer.test.ts` pending; `premium-screen.test.tsx` "pending: status, message…" | `premium-pending` |
  | canceled | `premium-screen.test.tsx` outcomes `canceled` | `premium-outcome-canceled` |
  | declined | `premium-screen.test.tsx` outcomes `declined` | `premium-outcome-failures` |
  | error | `premium-screen.test.tsx` outcomes `error` | `premium-outcome-failures` |
  | already-owned | `reducer.test.ts` A-20; `premium-screen.test.tsx` "already-owned" | `premium-outcome-failures` |
  | unverified | `verify.test.ts`; `premium-screen.test.tsx` "unverified" (no ack) | `premium-outcome-failures` (`store-acks` 0) |
  | unavailable | `premium-screen.test.tsx` outcomes `unavailable`, "product unavailable" | `premium-outcome-failures` (third Purchase tap, `storePurchase: …,unavailable,…` → `premium-message-unavailable`; the unavailable-product relaunch covers US2 AC4 separately) |
  | pending completed | `premium-screen.test.tsx` "fake-store-pending-completes"; `reducer.test.ts` | `premium-pending` |
  | pending declined | `premium-screen.test.tsx` "fake-store-pending-declined"; `premium-notice-banner.test.tsx` | `premium-pending` |
  | revocation | `fake-store.test.ts` integration; `app-services.test.ts` premium lost | `premium-revoke` |
  | restore found / none / error | `premium-screen.test.tsx` Restore cases | `premium-restore` |

  Every case has both; no new task was needed.
- Quickstart walk (T090): §2's commands pass (the app-config test lives at
  `src/config/app-config.test.ts`, not `src/app-config.test.ts`). §4 rows 1-8 each have a flow
  (`premium-first-launch`, `premium-purchase`, `premium-locked-classifier`, the two outcome flows,
  `premium-pending`, `premium-restore`, `premium-revoke`); row 9 (`fake-store-reset`) is covered by
  `src/testing/fake-store.test.ts` ("reset → free and the cache deleted", also through
  `FileEntitlementCache`). No row is without a test.
- A-27 (T091) still holds: `/premium` (`app/premium.tsx`) and `openPremium(id?)`
  (`src/ui/premium/premium-services.ts`) exist and are covered by `premium-screen.test.tsx` (route
  visit) and `main-screen.test.tsx`; 007 adds the Settings row that calls `openPremium()`.
- 2026-12-19, plan stage: confirmed `expo-file-system` 58.0.14 has `File.textSync()` and
  `File.move()`; Play Billing 9.2.1 is the newest on Google Maven (metadata updated 2026-12-08);
  `@expo/vector-icons` not needed for the indicator (native PNGs reused).
- 2026-12-19, CI stage (T094): run 50536126664 on 275101b, `gate` PASS. Android shard 1 15m34s
  (16 flows, 16 attempts), shard 2 12m30s (one flaky retry), 16 KB lane passed. iOS built the
  test app with the StoreKit module; `golden-ios` timed out on launch and the rest on install
  (failure kind `infra`), so the iOS premium flows did not run. The driver logged
  `mShowDialogs=unreadable`: the flag is not in `dumpsys activity` on this image, so A-44's
  dialog fix is unconfirmed beyond shard 1 passing without retries.

## Delegated reviews

- **2026-12-19, plan stage: English Premium strings** (FR-016, FR-021 to FR-023, FR-035; the list in
  contracts/premium-ui.md § Strings). Reviewed every new string. Checked:
  - native wording is kept where it exists: "You are using the Free version", "You are using the
    Premium version", "Your Premium purchase is pending", "Purchase Premium!", "Unavailable",
    "Purchase canceled." and the "elite patron, the best of the best of the best! Of the best!" line
    (FR-023);
  - the native pending description's "Visit pay.google.com" is replaced by store-neutral wording,
    because iOS has no such page;
  - the free description keeps the tongue-in-cheek tone, names the two classifiers and makes no
    accuracy claim; the screen adds 003's entertainment line, not new copy (FR-021, FR-023, D5);
  - no message contains an error code, order ID or technical term (FR-016, D3);
  - each outcome tells the user what to do next where there is something to do (US4);
  - "Restore Purchases" uses Apple's expected wording for the control (SC-006).
  Decision: approved as written in contracts/premium-ui.md.
