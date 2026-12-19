# Contract: Premium UI, wiring and strings

Thin adapters over the core (Principle II): every decision comes from `PremiumController`,
`premiumScreenView` and `indicatorView` (contracts/premium-core.md).

## Wiring

| Path | Change |
|---|---|
| `src/ui/premium/premium-services.ts` (+) | `sharedPremium(config)`: one `PremiumController` per process with the store from `createStoreSetup` (fake or real, contracts/test-launch.md), `FileEntitlementCache`, a real clock, a new `sessionId`, `expected = { productId: 'premium', packageName: store.packageName }`; subscribes to `AppState` (`active` → `foreground()`, else `background()`); calls `start()` once |
| `src/ui/app-services.ts` (~) | `AppServicesDeps.premium?: PremiumController`; `choose(id)` passes the locked ID to `openPremium(id)`; on `premium.onLost` → `selection.entitlementLost()` and queue the notice with `switched` = selection changed (research §9, A-16); on status change → `selection.entitlementsChanged()` |
| `src/ui/live/live-environment.tsx` (~) | Entitlements = `premiumEntitlements(premium, catalogue)` for the default catalogue (replaces `createTestEntitlementSource`); `openPremium` = `router.push('/premium?from=<id>')` through a navigation callback set by `app/index.tsx`; renders the fake-store controls in diagnostics |
| `packages/core/src/classifiers/picker.ts` (~) | `OpenPremium = (requestedId?: string) => void` |
| `src/testing/test-catalogue.ts`, `src/testing-stub/test-catalogue.ts` (~) | Both build `premiumEntitlements(status, CATALOGUE)` from the passed status source (the controller) and return the real `openPremium`. Until now the production stub ignored the source and used `CONSTANT_FREE` with no entry point (003 A-7); keeping that would lock paying users out in production |
| `src/config/built-features.ts` (~) | adds `premium-status` |
| `app/premium.tsx` (+) | Route: reads `from`, calls `openScreen(from)` on focus, `closeScreen()` on blur → `selection.premiumGranted(id)` when it returns an ID (FR-028) |
| `app/index.tsx`, `app/still.tsx` (~) | Provide the navigation callback; render `PremiumNoticeBanner` |

## Status indicator (`src/ui/premium/PremiumIndicator.tsx`, FR-020)

- Rendered by the live screen in the top start corner when `topBarEntries(built)` has
  `premium-status` visible (002 FR-033, FR-035: same corner in landscape).
- `testID`: `premium-indicator`; plus `premium-indicator-free` / `-pending` / `-premium` on the
  image so Maestro can assert the state.
- Image from `assets/images/premium/` (A-18): `ic_free`, `ic_premium_pending`, `ic_premium`.
- `accessibilityRole="button"`, `accessibilityLabel` = `indicator.<status>`; 44×44 minimum target;
  label updates on change, no separate announcement (FR-035).
- Tap → `openPremium()` (no requested classifier).

## Premium screen (`src/ui/premium/PremiumScreen.tsx`, FR-021 to FR-023)

Order, inside a `SafeAreaView` + `ScrollView`, text wrapping (no truncation; long prices and RTL):

| Element | testID | Content |
|---|---|---|
| Status line with status icon | `premium-status` (+ `premium-status-free/pending/premium/checking`) | `premium.status.<status>` |
| Humorous description | `premium-description` | `premium.description.<free/pending/premium>` |
| Entertainment note | `premium-entertainment` | 003 `framing.entertainment` (not new copy) |
| Product card: crown, name, description, price | `premium-product`, `premium-price` | `premium.product.name`, `premium.product.description`, `formatPrice` → `premium.price` "{price} ({currency})" or `premium.price.unavailable` |
| Purchase button | `premium-purchase` | `premium.purchase`; disabled per FR-022 |
| Disabled reason | `premium-purchase-reason` | `premium.disabled.<premium/pending/unavailable/busy>`; absent when enabled |
| Restore Purchases | `premium-restore` | `premium.restore`; visible unless premium (FR-014); disabled while busy (US6 AC4) |
| Message | `premium-message` (+ `premium-message-<outcome>`, `premium-message-restore-<found/none/unreachable>`, `premium-message-pending-failed`) | Outcome / restore / pending-failed message; `accessibilityLiveRegion="polite"` on Android and one `AccessibilityInfo.announceForAccessibility` on iOS (FR-035, 002 FR-042); neutral style for `canceled`, error style for errors, success style for success / restored |
| Back | `premium-back` | `premium.back`; `router.back()` |

The system back gesture and button behave like Back.

## Camera-screen notice (`src/ui/premium/PremiumNoticeBanner.tsx`, FR-009, FR-010)

- On the live and still screens; takes `consumeNotice()` when the screen is focused (A-17).
- `testID`: `premium-notice` (+ `premium-notice-lost`, `-lost-switched`, `-pending-failed`).
- Shown for 4 s, announced once politely; then removed. Same visual style as 005's
  `ShareFailedBanner`.

## Picker

Unchanged from 003: locked entries show the crown and the "<name>, premium" label while not premium
(FR-027, US3 AC1); choosing one calls `openPremium(id)` and keeps the selection.

## Strings (`packages/core/src/i18n/messages.ts` keys, `en.ts` values)

English values, reviewed under research.md "Delegated reviews". 008 translates them.

| Key | English |
|---|---|
| `premium.title` | Premium |
| `premium.status.free` | You are using the Free version |
| `premium.status.pending` | Your Premium purchase is pending |
| `premium.status.premium` | You are using the Premium version |
| `premium.status.checking` | Checking your purchases… |
| `premium.description.free` | Upgrade to unlock two phenomenal extra classifiers: Ancestry and Character Flaws! |
| `premium.description.pending` | Great things await you, as soon as your payment or approval goes through! |
| `premium.description.premium` | You are an elite patron, the best of the best of the best! Of the best! |
| `premium.product.name` | FaceBreak Premium |
| `premium.product.description` | Unlocks the Ancestry and Character Flaws classifiers. One purchase, yours to keep. |
| `premium.price` | {price} ({currency}) |
| `premium.price.unavailable` | Unavailable |
| `premium.purchase` | Purchase Premium! |
| `premium.restore` | Restore Purchases |
| `premium.back` | Back |
| `premium.disabled.premium` | You already have Premium. |
| `premium.disabled.pending` | Your purchase is waiting for payment or approval. |
| `premium.disabled.unavailable` | The store isn't available right now. |
| `premium.disabled.busy` | Talking to the store… |
| `premium.outcome.success` | Welcome to Premium! Ancestry and Character Flaws are now unlocked. |
| `premium.outcome.pending` | Your purchase is pending. It completes once the payment or approval goes through. |
| `premium.outcome.canceled` | Purchase canceled. |
| `premium.outcome.declined` | The payment didn't go through. Check your payment method in the store, then try again. |
| `premium.outcome.error` | The purchase couldn't be completed. Please try again. |
| `premium.outcome.alreadyOwned` | You already own Premium, and it has been restored. |
| `premium.outcome.unverified` | The purchase couldn't be verified. Try Restore Purchases, or contact support through the store. |
| `premium.outcome.unavailable` | Purchases aren't available on this device right now. Please try again later. |
| `premium.restore.found` | Your Premium purchase has been restored. |
| `premium.restore.none` | No previous Premium purchase was found for the account signed in to the store. |
| `premium.restore.unreachable` | The store couldn't be reached. Please try again later. |
| `premium.pending.failed` | Your pending Premium purchase didn't go through. |
| `premium.lost` | Premium is no longer active on this store account. |
| `premium.lost.switched` | Premium is no longer active on this store account, so FaceBreak switched to {classifier}. |
| `indicator.free` | Free version. Open Premium |
| `indicator.pending` | Premium purchase pending. Open Premium |
| `indicator.premium` | Premium version. Open Premium |

`{classifier}` in `premium.lost.switched` is filled with the localized `classifier.age` name (the
default, 003 FR-034), so the English text reads "…so FaceBreak switched to Age."
