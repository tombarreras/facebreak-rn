// The real store (006 contracts/store-billing-module.md § Adapter): maps the store-billing module's
// facts to the core's StorePort types. No decisions here: verification, grouping and every
// entitlement rule are in the core. The port never rejects.
import type { ProductDetails, PurchaseResult, QueryResult, StoreEvidence, StoreFailure, StorePort, StoreTransaction, StoreUpdate } from '@facebreak/core';
import { PREMIUM_PRODUCT_ID, STORE_FAILURES } from '@facebreak/core';

import type { NativePurchase, NativeQuery, NativeTransaction, StoreBillingModule } from '../../../modules/store-billing';
import { StoreBilling } from '../../../modules/store-billing';

export interface RealStore extends StorePort {
  readonly packageName: string;
}

const failure = (value: string | undefined): StoreFailure => ((STORE_FAILURES as readonly string[]).includes(value ?? '') ? (value as StoreFailure) : 'unknown');

function evidence(tx: NativeTransaction, packageName: string): StoreEvidence {
  if (typeof tx.originalJson === 'string') return { kind: 'android', originalJson: tx.originalJson, signatureValid: tx.signatureValid === true, packageName };
  return { kind: 'apple', platformVerified: tx.platformVerified === true };
}

export function toTransaction(tx: NativeTransaction, packageName: string): StoreTransaction {
  return {
    productId: String(tx.productId),
    state: tx.state === 'pending' || tx.state === 'revoked' ? tx.state : 'purchased',
    token: String(tx.token),
    acknowledged: tx.acknowledged === true,
    ownership: tx.ownership === 'family' ? 'family' : 'purchased',
    evidence: evidence(tx, packageName),
  };
}

function toQuery(result: NativeQuery | null | undefined, packageName: string): QueryResult {
  if (!result) return { ok: false, failure: 'unknown' };
  if (!result.ok) return { ok: false, failure: failure(result.failure) };
  return { ok: true, transactions: (result.transactions ?? []).map((tx) => toTransaction(tx, packageName)) };
}

function toPurchase(result: NativePurchase | null | undefined, packageName: string): PurchaseResult {
  if (!result) return { kind: 'failed', failure: 'unknown' };
  switch (result.kind) {
    case 'purchased':
      return { kind: 'purchased', transaction: toTransaction(result.transaction, packageName) };
    case 'pending':
      return result.transaction ? { kind: 'pending', transaction: toTransaction(result.transaction, packageName) } : { kind: 'pending' };
    default:
      return { kind: 'failed', failure: failure(result.failure) };
  }
}

async function safely<T>(call: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await call();
  } catch {
    return fallback;
  }
}

export function createRealStore(native: StoreBillingModule = StoreBilling): RealStore {
  const read = <T>(get: () => T, fallback: T): T => {
    try {
      return get();
    } catch {
      return fallback;
    }
  };
  const packageName = read(() => native.packageName, '');
  return {
    packageName,
    capabilities: { listsPending: read(() => native.listsPending, false) },
    queryOwned: () => safely(async () => toQuery(await native.queryOwned(), packageName), { ok: false, failure: 'unknown' }),
    loadProduct: () =>
      safely(async (): Promise<ProductDetails | null> => {
        const product = await native.loadProduct(PREMIUM_PRODUCT_ID);
        return product && typeof product.price === 'string' && typeof product.currency === 'string' ? { price: product.price, currency: product.currency } : null;
      }, null),
    purchase: () => safely(async () => toPurchase(await native.purchase(PREMIUM_PRODUCT_ID), packageName), { kind: 'failed', failure: 'unknown' }),
    restore: () => safely(async () => toQuery(await native.restore(), packageName), { ok: false, failure: 'unknown' }),
    finish: (token) => safely(async () => (await native.finish(token)) === true, false),
    onUpdate(listener: (update: StoreUpdate) => void) {
      const subscriptions = read(
        () => [
          native.onTransaction((tx) => listener({ kind: 'transaction', transaction: toTransaction(tx, packageName) })),
          native.onPurchaseFailed((event) => listener({ kind: 'purchase-failed', failure: failure(event.failure) })),
        ],
        [],
      );
      return () => {
        for (const subscription of subscriptions) subscription.remove();
      };
    },
  };
}
