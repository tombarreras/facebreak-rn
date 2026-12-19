import { describe, expect, it } from '@jest/globals';

import { DEFAULT_FAKE_STORE_SCRIPT, FakeStoreScriptError, parseFakeStoreScript, PURCHASE_STEPS } from './fake-script.ts';

describe('parseFakeStoreScript defaults (data-model.md § FakeStoreScript)', () => {
  it('not owned, $1.99 USD, queries ok, purchases succeed, restore auto, acks ok, 60 s', () => {
    expect(parseFakeStoreScript({})).toEqual({
      ownership: 'none',
      product: { price: '$1.99', currency: 'USD' },
      queries: [{ result: 'ok', delayMs: 0 }],
      purchases: ['success'],
      restore: 'auto',
      acks: 'ok',
      retryMs: 60_000,
      cacheSeed: null,
    });
    expect(parseFakeStoreScript({ storeQuery: '' })).toEqual(DEFAULT_FAKE_STORE_SCRIPT);
  });
});

describe('parseFakeStoreScript values', () => {
  it.each(['none', 'owned', 'family', 'pending'] as const)('storeOwned %s', (ownership) => {
    expect(parseFakeStoreScript({ storeOwned: ownership }).ownership).toBe(ownership);
  });

  it('storeProduct and storePrice', () => {
    expect(parseFakeStoreScript({ storeProduct: 'unavailable' }).product).toBeNull();
    expect(parseFakeStoreScript({ storeProduct: 'available', storePrice: '1,99 €,EUR' }).product).toEqual({ price: '1,99 €', currency: 'EUR' });
  });

  it('storeQuery steps with delays prefixing the next step', () => {
    expect(parseFakeStoreScript({ storeQuery: 'fail,delay:3000,ok' }).queries).toEqual([
      { result: 'fail', delayMs: 0 },
      { result: 'ok', delayMs: 3000 },
    ]);
  });

  it('storePurchase accepts all eight outcomes', () => {
    expect(parseFakeStoreScript({ storePurchase: PURCHASE_STEPS.join(',') }).purchases).toEqual(PURCHASE_STEPS);
    expect(PURCHASE_STEPS).toHaveLength(8);
  });

  it.each(['auto', 'found', 'none', 'error'] as const)('storeRestore %s', (restore) => {
    expect(parseFakeStoreScript({ storeRestore: restore }).restore).toBe(restore);
  });

  it('storeAck and storeRetrySeconds', () => {
    expect(parseFakeStoreScript({ storeAck: 'fail' }).acks).toBe('fail');
    expect(parseFakeStoreScript({ storeRetrySeconds: '1' }).retryMs).toBe(1000);
    expect(parseFakeStoreScript({ storeRetrySeconds: '600' }).retryMs).toBe(600_000);
  });
});

describe('the entitlement shorthand (A-15)', () => {
  it.each([
    ['free', 'none'],
    ['pending', 'pending'],
    ['premium', 'owned'],
  ] as const)('%s → ownership %s and the cache seed', (entitlement, ownership) => {
    expect(parseFakeStoreScript({ entitlement })).toMatchObject({ ownership, cacheSeed: entitlement });
  });

  it('explicit store arguments win', () => {
    expect(parseFakeStoreScript({ entitlement: 'premium', storeOwned: 'none' })).toMatchObject({ ownership: 'none', cacheSeed: 'premium' });
  });
});

describe('invalid values name the argument', () => {
  it.each([
    ['entitlement', 'gold'],
    ['storeOwned', 'maybe'],
    ['storeProduct', 'soon'],
    ['storePrice', '1.99'],
    ['storePrice', '$1.99,usd'],
    ['storePrice', ',USD'],
    ['storeQuery', 'ok,maybe'],
    ['storeQuery', 'ok,,fail'],
    ['storeQuery', 'delay:100'],
    ['storeQuery', 'ok,delay:100'],
    ['storeQuery', 'delay:x,ok'],
    ['storePurchase', 'success,refund'],
    ['storeRestore', 'later'],
    ['storeAck', 'maybe'],
    ['storeRetrySeconds', '0'],
    ['storeRetrySeconds', '601'],
    ['storeRetrySeconds', '1.5'],
    ['storeRetrySeconds', 'ten'],
  ])('%s = %s', (argument, raw) => {
    let error: unknown;
    try {
      parseFakeStoreScript({ [argument]: raw });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(FakeStoreScriptError);
    expect((error as FakeStoreScriptError).argument).toBe(argument);
  });
});
