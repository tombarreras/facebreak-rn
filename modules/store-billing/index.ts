// Local Expo module: Google Play Billing and StoreKit 2 (006 contracts/store-billing-module.md § JS
// API). The only code that talks to a store (FR-003, FR-030). It reports facts and makes no
// entitlement decision (Principle II); there is no consume, refund, reset or grant function (FR-032).
import { requireNativeModule } from 'expo';

export type NativeFailure = 'canceled' | 'declined' | 'already-owned' | 'unavailable' | 'network' | 'service' | 'unknown';

export interface NativeTransaction {
  readonly productId: string;
  readonly state: 'purchased' | 'pending' | 'revoked';
  /** Play purchaseToken / String(StoreKit transaction.id). */
  readonly token: string;
  /** Play isAcknowledged / StoreKit finished. */
  readonly acknowledged: boolean;
  readonly ownership: 'purchased' | 'family';
  /** Android only. */
  readonly originalJson?: string;
  /** Android only: false when no key is configured (A-12). */
  readonly signatureValid?: boolean;
  /** iOS only. */
  readonly platformVerified?: boolean;
}

export type NativeQuery = { readonly ok: true; readonly transactions: readonly NativeTransaction[] } | { readonly ok: false; readonly failure: NativeFailure };

export type NativePurchase =
  | { readonly kind: 'purchased'; readonly transaction: NativeTransaction }
  | { readonly kind: 'pending'; readonly transaction?: NativeTransaction }
  | { readonly kind: 'failed'; readonly failure: NativeFailure };

export interface NativeProduct {
  readonly price: string;
  readonly currency: string;
}

export interface Subscription {
  remove(): void;
}

export interface StoreBillingNative {
  /** Android: context.packageName; iOS: the bundle ID. */
  readonly packageName: string;
  /** Android true, iOS false (research A-9). */
  readonly listsPending: boolean;
  queryOwned(): Promise<NativeQuery>;
  loadProduct(productId: string): Promise<NativeProduct | null>;
  purchase(productId: string): Promise<NativePurchase>;
  restore(): Promise<NativeQuery>;
  finish(token: string): Promise<boolean>;
  addListener(event: 'onTransaction', listener: (transaction: NativeTransaction) => void): Subscription;
  addListener(event: 'onPurchaseFailed', listener: (event: { failure: NativeFailure }) => void): Subscription;
}

let native: StoreBillingNative | undefined;

/** The native module, loaded on first use (Jest and Expo Go have none). */
export function storeBilling(): StoreBillingNative {
  native ??= requireNativeModule<StoreBillingNative>('StoreBilling');
  return native;
}

/** The wrapper the real-store adapter uses: the native functions, typed. */
export const StoreBilling = {
  get packageName(): string {
    return storeBilling().packageName;
  },
  get listsPending(): boolean {
    return storeBilling().listsPending;
  },
  queryOwned: (): Promise<NativeQuery> => storeBilling().queryOwned(),
  loadProduct: (productId: string): Promise<NativeProduct | null> => storeBilling().loadProduct(productId),
  purchase: (productId: string): Promise<NativePurchase> => storeBilling().purchase(productId),
  restore: (): Promise<NativeQuery> => storeBilling().restore(),
  finish: (token: string): Promise<boolean> => storeBilling().finish(token),
  onTransaction: (listener: (transaction: NativeTransaction) => void): Subscription => storeBilling().addListener('onTransaction', listener),
  onPurchaseFailed: (listener: (event: { failure: NativeFailure }) => void): Subscription => storeBilling().addListener('onPurchaseFailed', listener),
};

export type StoreBillingModule = typeof StoreBilling;
