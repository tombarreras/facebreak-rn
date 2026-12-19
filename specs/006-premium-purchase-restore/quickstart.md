# Quickstart: validating Premium Purchase & Restore

How to prove the feature works. Contracts: [premium-core](contracts/premium-core.md),
[store-billing-module](contracts/store-billing-module.md), [premium-ui](contracts/premium-ui.md),
[test-launch](contracts/test-launch.md). Types: [data-model.md](data-model.md).

## 1. Prerequisites

- Node 24 and `npm ci` (no new global tool). Private assets as for 002–005 (`npm run assets:fetch`
  with `FACEBREAK_ASSETS_TOKEN`) only for device runs.
- No store account, Play key or App Store Connect access is needed for anything in §2–§4: every
  automated check uses the fake store.
- The dev machine is Windows: Android and iOS builds, emulators and simulators run in CI.

## 2. Fast local checks (Windows)

```sh
npm run typecheck
npm run lint
npx jest packages/core/src/premium          # every FR-004..FR-012 rule (FR-034)
npx jest src/adapters/store src/testing/fake-store src/ui/premium src/app-config.test.ts
npx jest tests/repo/premium-privacy.test.ts tests/repo/e2e-flows.test.ts
npm run verify:fast -- --only release-guard  # fake-store marker in test bundles, absent in production
```

Expected: all pass. `release-guard` lists `fake-store` as present in the Android and iOS test bundles
and absent from production (SC-007). `premium-privacy` reports no consume/reset call in
`modules/store-billing` and no IAP npm package.

Key-mod check by hand (optional):

```sh
APP_VARIANT=production npx expo prebuild --platform android --no-install --clean   # fails: FACEBREAK_PLAY_PUBLIC_KEY is required…
APP_VARIANT=test       npx expo prebuild --platform android --no-install --clean   # succeeds, no meta-data entry
```

(Delete the generated `android/` afterwards; it is git-ignored.)

## 3. Full gate (CI)

Push the branch; the `gate` job runs `npm run verify` on both platforms:
- `build-android`, `build-ios` compile `modules/store-billing`;
- `e2e-android`, `e2e-ios` run the eight `premium-*` flows plus every existing flow (the `entitlement`
  shorthand keeps 003's flows meaning the same);
- goldens unchanged (no model or pipeline change).

Expected: green on both platforms. Each SC-003 case maps to a flow in contracts/test-launch.md and a
Jest case in contracts/premium-core.md.

## 4. Scenario walk-through on a test build (emulator or simulator)

Launch arguments are passed as in the flows (`maestro test e2e/flows/<flow>.yaml`, or
`adb shell am start` with the same arguments).

| # | Arguments | Do | Expect |
|---|---|---|---|
| 1 | `storeOwned=owned`, clear data | Launch | Premium indicator within 5 s; Ancestry selectable and running (US1) |
| 2 | then `storeQuery=fail`, keep data | Relaunch | Premium on the first frame (SC-002) |
| 3 | defaults | Indicator → Purchase | Premium status, success message, button disabled with reason, `store-acks` 1 (US2) |
| 4 | defaults, Age selected | Choose Character Flaws → Back; again → Purchase → Back | Age kept the first time; Character Flaws running after purchase (US3, FR-028) |
| 5 | `storePurchase=canceled` etc. | Purchase | Matching message, status unchanged (US4) |
| 6 | `storePurchase=pending` | Purchase → `fake-store-pending-completes` | Pending, then premium with no tap (US5) |
| 7 | `storeOwned=owned`, `storeQuery=fail` | Premium → Restore Purchases | Restored message and premium (US6) |
| 8 | `storeOwned=owned` | `fake-store-revoke` | Free, locked markers back, notice on the camera screen (US7) |
| 9 | any | `fake-store-reset` | Back to free, `entitlement-cache` = none (FR-033) |

## 5. Real-store spot checks (maintainer, before each store release; not CI)

From spec Assumptions. They need store accounts and the Play key, so they are not part of this
feature's automated gate:
- **Play** (license tester, internal track, `FACEBREAK_PLAY_PUBLIC_KEY` set in the release build
  environment): purchase; pending with the slow test card; refund and revoke from Play Console, then
  two launches → free (A-8).
- **Play migration**: native 1.54 with a license tester who owns premium → update to this build
  offline, then online → premium with no action (SC-001).
- **iOS** (sandbox / TestFlight; product `premium` created with Family Sharing on, FR-024): purchase,
  Ask to Buy approve and decline (decline resolves after 24 h, A-9), restore on a second device, a
  family member, a sandbox refund.
