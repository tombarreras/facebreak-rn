// The store port (006 contracts/premium-core.md § StorePort; data-model.md § StoreTransaction,
// QueryResult, StoreFailure, ProductDetails, PurchaseResult). Implemented by the real-store adapter
// over modules/store-billing and by the test-only fake store. There is no consume, reset or grant
// method (FR-032).

/** Platform failures, grouped by the core (A5, FR-016): network, service and unknown are "error". */
export type StoreFailure = 'canceled' | 'declined' | 'already-owned' | 'unavailable' | 'network' | 'service' | 'unknown';

export const STORE_FAILURES: readonly StoreFailure[] = ['canceled', 'declined', 'already-owned', 'unavailable', 'network', 'service', 'unknown'];

/** Play: the signed purchase JSON and the on-device RSA result (research §5, A-13). */
export interface AndroidEvidence {
  readonly kind: 'android';
  readonly originalJson: string;
  readonly signatureValid: boolean;
  /** The app's package name, as the module reports it. */
  readonly packageName: string;
}

/** StoreKit 2: VerificationResult.verified (research §4). */
export interface AppleEvidence {
  readonly kind: 'apple';
  readonly platformVerified: boolean;
}

/** The test-only fake store (FR-031). */
export interface FakeEvidence {
  readonly kind: 'fake';
  readonly verified: boolean;
}

export type StoreEvidence = AndroidEvidence | AppleEvidence | FakeEvidence;

export type TransactionState = 'purchased' | 'pending' | 'revoked';

/** One purchase the store knows of; never created by the app (Key Entities "Store transaction"). */
export interface StoreTransaction {
  readonly productId: string;
  /** `revoked` only from iOS and the fake store (research A-8). */
  readonly state: TransactionState;
  /** Play purchase token / StoreKit transaction ID: what `finish` takes. */
  readonly token: string;
  /** Play isAcknowledged; StoreKit: finished. */
  readonly acknowledged: boolean;
  /** iOS Family Sharing (FR-024). */
  readonly ownership: 'purchased' | 'family';
  readonly evidence: StoreEvidence;
}

export type QueryResult = { readonly ok: true; readonly transactions: readonly StoreTransaction[] } | { readonly ok: false; readonly failure: StoreFailure };

/** Store-formatted localized price and its ISO 4217 currency (Key Entities "Product"). */
export interface ProductDetails {
  readonly price: string;
  readonly currency: string;
}

export type PurchaseResult =
  | { readonly kind: 'purchased'; readonly transaction: StoreTransaction }
  | { readonly kind: 'pending'; readonly transaction?: StoreTransaction }
  | { readonly kind: 'failed'; readonly failure: StoreFailure };

export type StoreUpdate =
  /** A pending purchase completed, Ask to Buy approved, or a revocation. */
  | { readonly kind: 'transaction'; readonly transaction: StoreTransaction }
  /** The fake store; Play reports the end of a pending purchase through a later query. */
  | { readonly kind: 'pending-ended'; readonly reason: 'declined' | 'canceled' | 'expired' }
  /** A purchase result with no waiting purchase() call. */
  | { readonly kind: 'purchase-failed'; readonly failure: StoreFailure };

export interface StoreCapabilities {
  /** Android and fake: true. iOS: false (research A-9). */
  readonly listsPending: boolean;
}

export interface StorePort {
  readonly capabilities: StoreCapabilities;
  /** Never rejects: failures are `{ ok: false }`. */
  queryOwned(): Promise<QueryResult>;
  /** `null` = unavailable; never rejects. */
  loadProduct(): Promise<ProductDetails | null>;
  /** Never rejects. */
  purchase(): Promise<PurchaseResult>;
  /** iOS: AppStore.sync() then the query; others: the query. Never rejects. */
  restore(): Promise<QueryResult>;
  /** Acknowledge (Play) / finish (App Store); false = retry later. */
  finish(token: string): Promise<boolean>;
  onUpdate(listener: (update: StoreUpdate) => void): () => void;
}
