// Test transactions for the premium core tests (not exported from the package).
import type { StoreTransaction } from './store-port.ts';
import type { ExpectedPurchase } from './verify.ts';

export const EXPECTED: ExpectedPurchase = { productId: 'premium', packageName: 'com.thomasjbarrerasconsulting.faces' };

export function fakeTx(overrides: Partial<StoreTransaction> & { verified?: boolean } = {}): StoreTransaction {
  const { verified = true, ...rest } = overrides;
  return { productId: 'premium', state: 'purchased', token: 'token-1', acknowledged: true, ownership: 'purchased', evidence: { kind: 'fake', verified }, ...rest };
}

export function playJson(fields: Record<string, unknown> = {}): string {
  return JSON.stringify({ orderId: 'GPA.1', packageName: EXPECTED.packageName, productId: 'premium', purchaseState: 0, purchaseToken: 'token-1', ...fields });
}

export function androidTx(json: string = playJson(), overrides: Partial<StoreTransaction> = {}, signatureValid = true, packageName = EXPECTED.packageName ?? ''): StoreTransaction {
  return { productId: 'premium', state: 'purchased', token: 'token-1', acknowledged: false, ownership: 'purchased', evidence: { kind: 'android', originalJson: json, signatureValid, packageName }, ...overrides };
}
