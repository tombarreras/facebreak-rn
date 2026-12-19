// Jest mock of the local store-billing module (contracts/store-billing-module.md § Adapter). Pure
// TypeScript: answers are set per test; listeners can be fired with `emitTransaction` and
// `emitPurchaseFailed`.
import type { NativeFailure, NativeProduct, NativePurchase, NativeQuery, NativeTransaction, StoreBillingModule, Subscription } from './index';

export type { NativeFailure, NativeProduct, NativePurchase, NativeQuery, NativeTransaction, StoreBillingModule, Subscription };

const transactionListeners = new Set<(transaction: NativeTransaction) => void>();
const failureListeners = new Set<(event: { failure: NativeFailure }) => void>();

export const mockState = {
  packageName: 'com.thomasjbarrerasconsulting.faces.test',
  listsPending: true,
};

export const StoreBilling = {
  get packageName(): string {
    return mockState.packageName;
  },
  get listsPending(): boolean {
    return mockState.listsPending;
  },
  queryOwned: jest.fn((): Promise<NativeQuery> => Promise.resolve({ ok: true, transactions: [] })),
  loadProduct: jest.fn((_productId: string): Promise<NativeProduct | null> => Promise.resolve({ price: '$1.99', currency: 'USD' })),
  purchase: jest.fn((_productId: string): Promise<NativePurchase> => Promise.resolve({ kind: 'failed', failure: 'canceled' })),
  restore: jest.fn((): Promise<NativeQuery> => Promise.resolve({ ok: true, transactions: [] })),
  finish: jest.fn((_token: string): Promise<boolean> => Promise.resolve(true)),
  onTransaction: (listener: (transaction: NativeTransaction) => void): Subscription => {
    transactionListeners.add(listener);
    return { remove: () => transactionListeners.delete(listener) };
  },
  onPurchaseFailed: (listener: (event: { failure: NativeFailure }) => void): Subscription => {
    failureListeners.add(listener);
    return { remove: () => failureListeners.delete(listener) };
  },
} satisfies StoreBillingModule;

export function storeBilling(): never {
  throw new Error('the native StoreBilling module is not available in Jest');
}

export function emitTransaction(transaction: NativeTransaction): void {
  for (const listener of [...transactionListeners]) listener(transaction);
}

export function emitPurchaseFailed(failure: NativeFailure): void {
  for (const listener of [...failureListeners]) listener({ failure });
}

export function listenerCount(): number {
  return transactionListeners.size + failureListeners.size;
}

/** Restores the default answers and removes every listener. */
export function resetStoreBillingMock(): void {
  mockState.packageName = 'com.thomasjbarrerasconsulting.faces.test';
  mockState.listsPending = true;
  transactionListeners.clear();
  failureListeners.clear();
  for (const fn of [StoreBilling.queryOwned, StoreBilling.loadProduct, StoreBilling.purchase, StoreBilling.restore, StoreBilling.finish]) fn.mockClear();
}
