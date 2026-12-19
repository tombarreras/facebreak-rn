import type { StoreUpdate } from '@facebreak/core';

import * as billing from '../../../modules/store-billing';
import { createRealStore } from './real-store';

const mock = billing as unknown as typeof import('../../../modules/store-billing/mock');
const PLAY_JSON = '{"packageName":"com.thomasjbarrerasconsulting.faces.test","productId":"premium","purchaseState":0}';

beforeEach(() => mock.resetStoreBillingMock());

describe('createRealStore (contracts/store-billing-module.md § Adapter)', () => {
  it('maps Android transactions to android evidence with the module package name', async () => {
    mock.StoreBilling.queryOwned.mockResolvedValueOnce({
      ok: true,
      transactions: [{ productId: 'premium', state: 'purchased', token: 'tok', acknowledged: false, ownership: 'purchased', originalJson: PLAY_JSON, signatureValid: true }],
    });
    await expect(createRealStore().queryOwned()).resolves.toEqual({
      ok: true,
      transactions: [
        {
          productId: 'premium',
          state: 'purchased',
          token: 'tok',
          acknowledged: false,
          ownership: 'purchased',
          evidence: { kind: 'android', originalJson: PLAY_JSON, signatureValid: true, packageName: 'com.thomasjbarrerasconsulting.faces.test' },
        },
      ],
    });
  });

  it('maps iOS transactions to apple evidence, with family ownership and revocations', async () => {
    mock.StoreBilling.restore.mockResolvedValueOnce({
      ok: true,
      transactions: [{ productId: 'premium', state: 'revoked', token: '42', acknowledged: true, ownership: 'family', platformVerified: true }],
    });
    const result = await createRealStore().restore();
    expect(result).toEqual({
      ok: true,
      transactions: [{ productId: 'premium', state: 'revoked', token: '42', acknowledged: true, ownership: 'family', evidence: { kind: 'apple', platformVerified: true } }],
    });
  });

  it.each(['canceled', 'declined', 'already-owned', 'unavailable', 'network', 'service', 'unknown'] as const)('maps the native failure %s', async (failure) => {
    mock.StoreBilling.purchase.mockResolvedValueOnce({ kind: 'failed', failure });
    await expect(createRealStore().purchase()).resolves.toEqual({ kind: 'failed', failure });
    mock.StoreBilling.queryOwned.mockResolvedValueOnce({ ok: false, failure });
    await expect(createRealStore().queryOwned()).resolves.toEqual({ ok: false, failure });
  });

  it('maps an unexpected failure code to unknown', async () => {
    mock.StoreBilling.purchase.mockResolvedValueOnce({ kind: 'failed', failure: 'mystery' as never });
    await expect(createRealStore().purchase()).resolves.toEqual({ kind: 'failed', failure: 'unknown' });
  });

  it('maps purchased and pending purchases', async () => {
    const tx = { productId: 'premium', state: 'pending' as const, token: 't', acknowledged: false, ownership: 'purchased' as const, platformVerified: true };
    mock.StoreBilling.purchase.mockResolvedValueOnce({ kind: 'pending' });
    await expect(createRealStore().purchase()).resolves.toEqual({ kind: 'pending' });
    mock.StoreBilling.purchase.mockResolvedValueOnce({ kind: 'pending', transaction: tx });
    await expect(createRealStore().purchase()).resolves.toMatchObject({ kind: 'pending', transaction: { state: 'pending', token: 't' } });
    mock.StoreBilling.purchase.mockResolvedValueOnce({ kind: 'purchased', transaction: { ...tx, state: 'purchased' } });
    await expect(createRealStore().purchase()).resolves.toMatchObject({ kind: 'purchased', transaction: { state: 'purchased' } });
  });

  it('loads the premium product', async () => {
    await expect(createRealStore().loadProduct()).resolves.toEqual({ price: '$1.99', currency: 'USD' });
    expect(mock.StoreBilling.loadProduct).toHaveBeenCalledWith('premium');
    mock.StoreBilling.loadProduct.mockResolvedValueOnce(null);
    await expect(createRealStore().loadProduct()).resolves.toBeNull();
  });

  it('turns events into store updates and unsubscribes', () => {
    const updates: StoreUpdate[] = [];
    const unsubscribe = createRealStore().onUpdate((update) => updates.push(update));
    mock.emitTransaction({ productId: 'premium', state: 'purchased', token: 't', acknowledged: false, ownership: 'purchased', platformVerified: true });
    mock.emitPurchaseFailed('declined');
    expect(updates).toEqual([
      { kind: 'transaction', transaction: { productId: 'premium', state: 'purchased', token: 't', acknowledged: false, ownership: 'purchased', evidence: { kind: 'apple', platformVerified: true } } },
      { kind: 'purchase-failed', failure: 'declined' },
    ]);
    unsubscribe();
    expect(mock.listenerCount()).toBe(0);
  });

  it('takes listsPending from the module', () => {
    mock.mockState.listsPending = false;
    expect(createRealStore().capabilities.listsPending).toBe(false);
  });

  it('never rejects: a rejecting native call resolves as a failure', async () => {
    mock.StoreBilling.queryOwned.mockRejectedValueOnce(new Error('boom'));
    mock.StoreBilling.restore.mockRejectedValueOnce(new Error('boom'));
    mock.StoreBilling.loadProduct.mockRejectedValueOnce(new Error('boom'));
    mock.StoreBilling.purchase.mockRejectedValueOnce(new Error('boom'));
    mock.StoreBilling.finish.mockRejectedValueOnce(new Error('boom'));
    const store = createRealStore();
    await expect(store.queryOwned()).resolves.toEqual({ ok: false, failure: 'unknown' });
    await expect(store.restore()).resolves.toEqual({ ok: false, failure: 'unknown' });
    await expect(store.loadProduct()).resolves.toBeNull();
    await expect(store.purchase()).resolves.toEqual({ kind: 'failed', failure: 'unknown' });
    await expect(store.finish('t')).resolves.toBe(false);
  });
});
