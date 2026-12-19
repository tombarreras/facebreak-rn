// The real JS wrapper with the native module mocked, and the Jest mock's shape
// (contracts/store-billing-module.md § JS API; tasks T020).
import * as mock from './mock';
import { StoreBilling } from './index';

const mockNative = {
  packageName: 'com.thomasjbarrerasconsulting.faces',
  listsPending: true,
  queryOwned: jest.fn(),
  loadProduct: jest.fn(),
  purchase: jest.fn(),
  restore: jest.fn(),
  finish: jest.fn(),
  addListener: jest.fn(() => ({ remove: jest.fn() })),
};
jest.mock('expo', () => ({ requireNativeModule: jest.fn(() => mockNative) }));

const API = ['packageName', 'listsPending', 'queryOwned', 'loadProduct', 'purchase', 'restore', 'finish', 'onTransaction', 'onPurchaseFailed'];

describe('modules/store-billing wrapper', () => {
  it('exposes exactly the contract API, with no consume, reset or grant function (FR-032)', () => {
    expect(Object.keys(StoreBilling).sort()).toEqual([...API].sort());
    expect(Object.keys(mock.StoreBilling).sort()).toEqual([...API].sort());
    for (const name of Object.keys(StoreBilling)) expect(name).not.toMatch(/consume|reset|grant|refund/i);
  });

  it('passes calls through to the native module', async () => {
    mockNative.queryOwned.mockResolvedValue({ ok: true, transactions: [] });
    mockNative.loadProduct.mockResolvedValue({ price: '$1.99', currency: 'USD' });
    mockNative.purchase.mockResolvedValue({ kind: 'pending' });
    mockNative.restore.mockResolvedValue({ ok: false, failure: 'network' });
    mockNative.finish.mockResolvedValue(true);
    expect(StoreBilling.packageName).toBe('com.thomasjbarrerasconsulting.faces');
    expect(StoreBilling.listsPending).toBe(true);
    await expect(StoreBilling.queryOwned()).resolves.toEqual({ ok: true, transactions: [] });
    await expect(StoreBilling.loadProduct('premium')).resolves.toEqual({ price: '$1.99', currency: 'USD' });
    expect(mockNative.loadProduct).toHaveBeenCalledWith('premium');
    await expect(StoreBilling.purchase('premium')).resolves.toEqual({ kind: 'pending' });
    await expect(StoreBilling.restore()).resolves.toEqual({ ok: false, failure: 'network' });
    await expect(StoreBilling.finish('t1')).resolves.toBe(true);
    expect(mockNative.finish).toHaveBeenCalledWith('t1');
  });

  it('subscribes to the two events', () => {
    const listener = jest.fn();
    StoreBilling.onTransaction(listener);
    StoreBilling.onPurchaseFailed(listener);
    expect(mockNative.addListener).toHaveBeenCalledWith('onTransaction', listener);
    expect(mockNative.addListener).toHaveBeenCalledWith('onPurchaseFailed', listener);
  });
});

describe('modules/store-billing mock', () => {
  beforeEach(() => mock.resetStoreBillingMock());

  it('fires listeners until removed', () => {
    const listener = jest.fn();
    const subscription = mock.StoreBilling.onTransaction(listener);
    const tx = { productId: 'premium', state: 'purchased' as const, token: 't', acknowledged: false, ownership: 'purchased' as const };
    mock.emitTransaction(tx);
    expect(listener).toHaveBeenCalledWith(tx);
    subscription.remove();
    mock.emitTransaction(tx);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(mock.listenerCount()).toBe(0);
  });
});
