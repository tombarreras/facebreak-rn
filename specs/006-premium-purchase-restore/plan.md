# Implementation Plan: Premium Purchase & Restore

**Branch**: `006-premium-purchase-restore` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-premium-purchase-restore/spec.md`

## Summary

Sell the one-time non-consumable `premium` on Google Play and the App Store; it unlocks Ancestry and
Character Flaws. Existing Play buyers become premium on first launch with no taps; from then on the
entitlement is cached on the device and only store answers change it (a refund or revocation at once,
"not owned" only after two launches in a row). Add the free / pending / premium indicator, the
Premium screen with Purchase and Restore Purchases, every FR-016 outcome, pending purchases (Play
delayed payment, iOS Ask to Buy), acknowledgement, iOS Family Sharing, and a fake store that scripts
all of it in test builds.

Technical approach ([research.md](research.md)):
- **Core** (§5, §7): `packages/core/src/premium/` holds the `StorePort` interface, purchase
  verification rules, the entitlement record, a pure `entitlementReducer` and a thin
  `PremiumController` that implements 003's `EntitlementStatusSource`, so the picker, selection and
  both screens get the real status through the existing `premiumEntitlements`.
- **Store module** (§1–§4): a fourth local Expo module, `modules/store-billing`: Play Billing 9.2.1 with
  on-device RSA signature checks (key injected at prebuild, never committed), and StoreKit 2 with its
  built-in verification, `Transaction.updates`, Family Sharing and `AppStore.sync()`. No IAP npm
  package, no server.
- **Cache** (§6): `entitlement.json`, read synchronously before the first frame, written atomically.
- **UI** (§9, §11): indicator in the live screen's top start corner, `app/premium.tsx` route, a
  camera-screen notice for downgrades and failed pending purchases; the locked-classifier return
  (FR-028) uses 003's `premiumGranted`.
- **Tests** (§10, §12, §13): `src/testing/fake-store.ts` behind the release guard, launch arguments
  that script ownership, product, queries, purchases, restore and acks, hidden event controls, eight
  Maestro flows, and a privacy repo test.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (`strict`), Node.js 24 for tooling; Kotlin and Swift in the
new `modules/store-billing` local Expo module.

**Primary Dependencies**: existing: Expo SDK 58 (`expo` 58.0.26), React Native 0.88.1, React 19.3.0,
`expo-router` 58.0.32, `expo-file-system` 58.0.14 (`File.textSync`, `move`),
`react-native-launch-arguments` 4.1.1, 003's `premiumEntitlements` / `SelectionController`. New
(pinned): Android `com.android.billingclient:billing:9.2.1` in the module's Gradle file (research
A-7). iOS StoreKit 2 is a system framework. No new npm dependency.

**Storage**: `entitlement.json` in the app's document directory (status, source, last confirmed,
pending since, not-owned session count and session, acknowledgement due), read synchronously at
start, written via `.part` + move. Nothing else; no network except the platform stores.

**Testing**: Jest 30.5.2 (core in Node; app project with `jest-expo` and the module mock; tests
project for repo checks), Maestro flows on the fake camera and fake store on Android and iOS in CI;
release guard; `app-config` test for the key mod. Goldens unchanged.

**Target Platform**: Android (minSdk 26; CI emulator API 35 and the 16 KB lane) and iOS 16.4+ (Expo 58
minimum; CI simulator). All device work runs in CI (Windows dev machine).

**Project Type**: mobile app (Expo, CNG) with the `@facebreak/core` workspace package.

**Performance Goals**: cached status on the first rendered frame (SC-002; one < 5 ms synchronous
read); indicator updated within 5 s of the store's reply (US1 AC1; one reducer step); SC-004 ≤ 3 taps
from the indicator to a completed purchase.

**Constraints**: only store APIs on the network (FR-003); no secret in the repository and a production
build fails without the Play key (FR-019); acknowledgement only after the entitlement is recorded and
within Play's 3-day window (FR-017, SC-005); fake store and reset only in test builds (FR-032, FR-033);
no `.so` added (16 KB); no blocked permission (BILLING only); timers only in the foreground (FR-012).

**Scale/Scope**: 9 core modules (`premium/*`), 1 small core change (`OpenPremium` takes the requested
classifier), 1 native module (Kotlin + Swift, 6 functions, 2 events), 2 adapters (real store, cache
file), 1 config mod, 1 route + 3 components, ~36 strings, 1 test-only surface (replacing 003's
`test-entitlement`), 9 launch arguments, 8 Maestro flows, 1 repo test.

No NEEDS CLARIFICATION remains: every open point is settled in [research.md](research.md) (§1–§14,
clarify assumptions A1–A5, plan and task assumptions A-6 to A-27).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below).*

| Principle | Requirement | How this plan complies | Status |
|-----------|-------------|------------------------|--------|
| **I. Spec First** | Spec, plan and tasks before production code; behaviour changes update the spec first | `spec.md` is clarified (Session 2026-12-19, A1–A5) with its checklist. The plan adds no behaviour beyond it; interpretations (library choice, Android refunds via FR-008, iOS pending expiry, ack after the write settles, key at prebuild, notice placement, `entitlement` shorthand, fake-store acknowledgement, icon densities, Settings entry) are A-6 to A-27, each tied to a requirement | PASS |
| **II. Pure TypeScript Core** | Logic in the core; no RN/Expo/native imports; Jest in Node; thin adapters; every core module tested | Entitlement rules, verification decisions (package, product, state), outcome grouping, cache format, streak and pending rules, query schedule, view models and the fake-store script parser live in `packages/core/src/premium/`, each with `*.test.ts`. Kotlin does only the RSA check and Play calls; Swift only StoreKit calls; adapters only map types. `core-boundary` enforces imports | PASS |
| **III. Injectable Camera Pipeline** | Injected frames through the same interface; camera features testable without a camera | No camera change. Every premium flow runs on the fake camera (US1 and US3 assert premium classifier results on a fixture); the store is injected the same way through `StorePort` | PASS |
| **IV. Golden-Output Model Tests** | Shipped models have golden tests; pass before runtime/preprocessing changes merge | No model, runtime, preprocessing or display change; model, pipeline, display and share goldens stay unchanged and gate as before | PASS |
| **V. End-to-End Coverage with Maestro** | Each user-facing feature has a Maestro flow for its primary scenario; fake camera only; passes on iOS and Android | Eight flows cover all seven stories' primary scenarios and every SC-003 case, on the fake camera and fake store, on Android and iOS; real billing is never used in automation | PASS |
| **VI. No Secrets in the Repository** | No keys, keystores, profiles, credentials, `.env*` | The Play public key comes from `FACEBREAK_PLAY_PUBLIC_KEY` at prebuild (FR-019); production prebuild fails without it; `premium-privacy` repo test fails if a base64 RSA key is committed; iOS needs no key. No CI job needs it | PASS |
| Tech constraints | Expo + TS strict; platform code behind shared interfaces; on-device; Jest + Maestro; entertainment framing | `StorePort` is the shared interface with Android, iOS and fake implementations; the Premium screen carries 003's entertainment line and frames both classifiers as entertainment (FR-023, D5) | PASS |
| Privacy | No ads/analytics/tracking; network only to store purchase APIs | No SDK besides Play Billing and StoreKit; no server, no receipt service (FR-003); `premium-privacy` test rejects IAP npm packages; nothing is logged or sent | PASS |
| Release & migration | App ID, versionCode > 54, product ID `premium`, existing purchases restored on first launch, premium unlocks two classifiers, premium status migrated | IDs unchanged; product ID constant `premium`; first-launch query restores Play buyers with no action (FR-013, US1, quickstart §5 migration check); only Ancestry and Character Flaws are gated (003 tiers); Play's own records are the migration source | PASS |
| Workflow & gates | Constitution Check; typecheck, lint, Jest, golden, Maestro gates | This section; all gates run in `npm run verify` and the CI `gate`, with the new flows, module, surface and repo test added | PASS |
| Delegated reviews | Maintainer review steps done by the agent and recorded | English Premium strings reviewed and recorded in research.md "Delegated reviews". No fixture changes | PASS |

**Result**: no violations. No exception is needed.

### Post-design re-check (after Phase 1)

Re-checked against [data-model.md](data-model.md) and [contracts/](contracts/):
- `premium-core.md` uses plain TypeScript types and ports only; the reducer has a Jest case list for
  every FR-004–FR-012 rule (II);
- `store-billing-module.md` returns facts (signature valid, platform verified, raw codes) and makes
  no entitlement decision; it has no consume, reset or grant function (II, FR-032);
- the camera pipeline is untouched and every flow uses the fake camera (III); no golden changes (IV);
- every story maps to a flow in `test-launch.md` and a row in `quickstart.md` §4 (V);
- the key is read from the environment in a prebuild mod; the fake store is a registered release-guard
  surface with a stub (VI, FR-032).

Still PASS. Known risks, tracked and not exceptions:
- **Play Billing 9.x API drift** (A-7): if a call moved, pin 8.3.0; only the Kotlin file changes.
- **Real-store paths are not exercised in CI**: the native module is compiled in CI, and its
  mapping is unit-tested through the mock, but purchases against Play and the App Store are covered
  only by the maintainer's manual spot checks (spec Assumptions, quickstart §5).
- **iOS Ask to Buy decline** is only seen as a 24-hour expiry (A-9); a declined request shows pending
  for up to a day, which matches what StoreKit can tell an app.
- **Cache tampering on rooted/jailbroken devices** is accepted (spec D6).

## Project Structure

### Documentation (this feature)

```text
specs/006-premium-purchase-restore/
├── spec.md
├── plan.md              # this file
├── research.md          # decisions §1-§14, A1-A5, A-6..A-27, delegated reviews
├── data-model.md        # record, transactions, outcomes, controller state, fake script
├── quickstart.md        # validation guide
├── contracts/
│   ├── premium-core.md          # core modules, StorePort, reducer, controller
│   ├── store-billing-module.md  # local Expo module, adapters, key mod
│   ├── premium-ui.md            # wiring, indicator, Premium screen, notice, strings
│   └── test-launch.md           # fake store arguments, controls, surface, checks, Maestro flows
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

New (+) and changed (~) paths; everything else is as 001–005, 009 and 010 left it.

```text
app.config.ts                        ~ withPlayPublicKey mod (FACEBREAK_PLAY_PUBLIC_KEY; production requires it)
app/premium.tsx                      + Premium route (open/close, FR-028 return)
app/index.tsx, app/still.tsx         ~ navigation callback for openPremium; notice banner
assets/images/premium/               + ic_free, ic_premium, ic_premium_pending @1x/@2x/@3x (A-18)

modules/store-billing/               + local Expo module (contracts/store-billing-module.md)
├── expo-module.config.json, index.ts, mock.ts, index.test.ts
├── android/build.gradle             + billing 9.2.1
├── android/…/StoreBillingModule.kt, PurchaseSignature.kt
└── ios/StoreBillingModule.swift, StoreBilling.podspec

packages/core/src/
├── premium/                         + constants, store-port, verify, outcomes, record, reducer,
│                                      controller, views, fake-script, index (+ tests)
├── classifiers/picker.ts            ~ OpenPremium(requestedId?)
├── classifiers/entitlements.ts      ~ CONSTANT_FREE kept for tests; comment points to PremiumController
├── i18n/messages.ts, en.ts          ~ premium.*, indicator.* keys
└── index.ts                         ~ export premium

src/
├── adapters/store/                  + real-store.ts, entitlement-file.ts (+ tests)
├── adapters/launch-args.ts          ~ store, storeOwned, storeProduct, storePrice, storeQuery,
│                                      storePurchase, storeRestore, storeAck, storeRetrySeconds; entitlement shorthand
├── config/built-features.ts         ~ premium-status
├── testing/                         + fake-store.ts, fake-store-controls.tsx (+ tests)
│                                    - test-entitlement.ts (+ test), replaced (A-15)
├── testing-stub/                    + stubs for both; - test-entitlement.ts
│                                    ~ test-catalogue.ts: production uses the passed status source
│                                      (the controller) instead of CONSTANT_FREE, and keeps openPremium
├── ui/app-services.ts               ~ premium controller, lost/gained wiring, openPremium(id)
├── ui/premium/                      + premium-services.ts, PremiumIndicator.tsx, PremiumScreen.tsx,
│                                      PremiumNoticeBanner.tsx (+ tests)
├── ui/live/                         ~ LiveScreen.tsx (top bar indicator, notice), live-environment.tsx
└── ui/still/                        ~ StillScreen.tsx (notice), still-environment.tsx

scripts/verify/release-guard/surfaces.json  ~ fake-store in, test-entitlement out
tests/repo/premium-privacy.test.ts   + research §12
tests/repo/e2e-flows.test.ts         ~ new test IDs
e2e/flows/                           + premium-first-launch, premium-purchase, premium-locked-classifier,
                                       premium-outcome-canceled, premium-outcome-failures, premium-pending,
                                       premium-restore, premium-revoke
                                     ~ classifiers-premium (Back after each Premium screen opening)
```

**Structure Decision**: keep the single Expo app plus `packages/core`. Premium logic gets its own
core folder (`premium/`) next to `live/`, `still/` and `share/`; store access goes into a fourth
local module under `modules/`, like 002's detector, 004's still-image and 005's share-image modules.
Test-only code follows the `src/testing/` + stub pattern.

## Implementation notes for tasks

Order that keeps the gate green at each step:
1. Core: `constants`, `store-port`, `verify`, `outcomes`, `record`, `reducer` (the full FR-034 case
   list), `controller`, `views`, `fake-script`; `OpenPremium(requestedId?)`; strings.
2. Fake store + controls + stubs; surface swap in `surfaces.json`; launch arguments with the
   `entitlement` shorthand; remove `test-entitlement`. Existing flows and Jest stay green.
3. Cache adapter; `premium-services`; `AppServices` wiring; live environment uses the controller.
4. UI: indicator (`premium-status` built), Premium route and screen, notice banner on live and still;
   app Jest tests.
5. `modules/store-billing` (Android first, iOS in CI), mock, real-store adapter; `withPlayPublicKey`
   and its `app-config` tests; `premium-privacy` repo test.
6. Maestro flows (eight new, `classifiers-premium` updated); full CI on both platforms.
7. Record the CI run under research.md "Validation log".

Maintainer touchpoints before the first store release (not blockers for this feature; no CI job
needs them): set `FACEBREAK_PLAY_PUBLIC_KEY` in the release build environment; create the iOS
`premium` product with Family Sharing on and a price point; run quickstart §5.

## Complexity Tracking

No constitution violation. Added complexity, justified:

| Addition | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| A fourth local native module (`store-billing`) | Play Billing and StoreKit 2 with raw verification data and response codes (FR-016, FR-018), and nothing else in the binary (FR-003) | `expo-iap` / `react-native-iap` ship hosted-verification and other-store code paths and normalise the codes; RevenueCat is a non-store backend |
| A persisted entitlement record with a session streak | FR-006 and FR-008 (paying users never look free offline; refunds still honoured) | Native's in-memory status shows free at every cold start (spec D1) |
| A launch-argument fake store with event controls | FR-031 to FR-034: every outcome scriptable on both platforms without real billing | StoreKit configuration files and Play test cards need accounts and cannot run on Android emulators in CI |
