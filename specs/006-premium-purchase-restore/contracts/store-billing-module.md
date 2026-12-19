# Contract: `modules/store-billing` (local Expo module) and its adapters

The only code that talks to a store (FR-003, FR-030). Research §1 to §5, §8.

## Layout

```text
modules/store-billing/
├── expo-module.config.json      # name StoreBilling; android + ios
├── index.ts                     # requireNativeModule('StoreBilling') + types below
├── mock.ts                      # Jest mock (app project), like share-image/mock.ts
├── index.test.ts
├── android/build.gradle         # implementation "com.android.billingclient:billing:9.2.1" (A-7)
├── android/src/main/java/expo/modules/storebilling/StoreBillingModule.kt
├── android/src/main/java/expo/modules/storebilling/PurchaseSignature.kt  # SHA1withRSA (native Security.java)
├── ios/StoreBilling.podspec
└── ios/StoreBillingModule.swift # StoreKit 2
```

## JS API (`index.ts`)

```ts
export type NativeFailure = 'canceled' | 'declined' | 'already-owned' | 'unavailable' | 'network' | 'service' | 'unknown';

export interface NativeTransaction {
  productId: string;
  state: 'purchased' | 'pending' | 'revoked';
  token: string;                     // purchaseToken / String(transaction.id)
  acknowledged: boolean;             // isAcknowledged / finished
  ownership: 'purchased' | 'family';
  // Android only
  originalJson?: string;
  signatureValid?: boolean;          // false when no key is configured (A-12)
  // iOS only
  platformVerified?: boolean;
}

export type NativeQuery = { ok: true; transactions: NativeTransaction[] } | { ok: false; failure: NativeFailure };
export type NativePurchase =
  | { kind: 'purchased'; transaction: NativeTransaction }
  | { kind: 'pending'; transaction?: NativeTransaction }
  | { kind: 'failed'; failure: NativeFailure };

export interface StoreBillingNative {
  readonly packageName: string;      // Android: context.packageName; iOS: bundle ID
  readonly listsPending: boolean;    // Android true, iOS false
  queryOwned(): Promise<NativeQuery>;
  loadProduct(productId: string): Promise<{ price: string; currency: string } | null>;
  purchase(productId: string): Promise<NativePurchase>;
  restore(): Promise<NativeQuery>;
  finish(token: string): Promise<boolean>;
  addListener(event: 'onTransaction', listener: (tx: NativeTransaction) => void): { remove(): void };
  addListener(event: 'onPurchaseFailed', listener: (e: { failure: NativeFailure }) => void): { remove(): void };
}
```

No function in either platform consumes, refunds, resets or grants a purchase (FR-032;
`tests/repo/premium-privacy.test.ts` scans the sources).

## Android behaviour

- One `BillingClient` (application context), pending purchases enabled for one-time products,
  automatic service reconnection. Every call connects first; a connection failure resolves with
  `{ ok: false, failure }` / `null` / `failed`, never rejects.
- Key: `PackageManager.getApplicationInfo(..., GET_META_DATA).metaData.getString("com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY")`;
  absent → `signatureValid: false` on every purchase.
- `purchase()` needs the current Activity; it keeps one pending promise and resolves it from
  `PurchasesUpdatedListener`. A listener call with no pending promise emits `onTransaction` per
  purchase or `onPurchaseFailed`.
- Response-code mapping as research §2; the declined sub-response is read from the `BillingResult`.

## iOS behaviour

- A `Task` over `Transaction.updates` starts at module creation and emits `onTransaction` for every
  `premium` transaction (verified or not, with `platformVerified`), including revocations
  (`revocationDate != nil` → `state: 'revoked'`).
- `queryOwned()`: `Transaction.currentEntitlements` for `premium`, plus `Transaction.latest(for:)` when
  revoked; `Transaction.unfinished` items are included (spec Edge Cases "crash"). A StoreKit error →
  `{ ok: false }`.
- `purchase()`: `.success` → `purchased`; `.pending` → `pending` (Ask to Buy, FR-025); `.userCancelled`
  → `failed: canceled`; errors mapped as research §4.
- `restore()`: `try await AppStore.sync()`, then `queryOwned()`. Any sync failure, including the
  user dismissing the sign-in sheet, resolves `{ ok: false, failure }`; the core shows
  `premium.restore.unreachable` for every failed restore (FR-014 has three results only).
- `finish(token)`: finishes the matching verified transaction held from the last query/update.
- `ownershipType == .familyShared` → `ownership: 'family'` (FR-024).

## Adapter (`src/adapters/store/real-store.ts`)

`createRealStore(native = StoreBilling): StorePort` maps `Native*` to the core types:
`evidence` is `{ kind: 'android', originalJson, signatureValid, packageName }` on Android and
`{ kind: 'apple', platformVerified }` on iOS; `onTransaction` → `{ kind: 'transaction' }`,
`onPurchaseFailed` → `{ kind: 'purchase-failed' }`; `capabilities.listsPending` from the module.
Unit tests use `mock.ts`.

## Cache adapter (`src/adapters/store/entitlement-file.ts`)

`FileEntitlementCache implements EntitlementCachePort` over `Paths.document/entitlement.json`:
`read()` uses `File.textSync()` and `parseEntitlementRecord`, returning null on any error;
`write()` serializes through one promise chain, writes `entitlement.json.part`, then moves it over
the old file (research §6); `null` deletes the file.

## Config (`app.config.ts`)

- `withPlayPublicKey(variant)`: a `withAndroidManifest` mod adding
  `<meta-data android:name="com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY" android:value="…"/>`
  from `FACEBREAK_PLAY_PUBLIC_KEY`. Production without a valid key → throws
  `"FACEBREAK_PLAY_PUBLIC_KEY is required for production builds (006 FR-019)"`. Test and development
  without it → no entry. The value is never echoed in errors or logs.
- No iOS config: StoreKit needs no Info.plist key; the In-App Purchase capability is on for the App
  ID in App Store Connect (maintainer, with the product and Family Sharing, FR-024).
- The Play Billing library adds `com.android.vending.BILLING`; it is not a blocked permission
  (004 `permissions` check unchanged).
