import { describe, expect, it } from '@jest/globals';

import { androidTx, EXPECTED, fakeTx, playJson } from './test-data.ts';
import { classifyQuery, verifyPurchase } from './verify.ts';

describe('verifyPurchase: Android (research §5, A-13)', () => {
  it('verifies a valid signature over matching JSON', () => {
    expect(verifyPurchase(androidTx(), EXPECTED)).toBe(true);
  });

  it('accepts productIds containing premium', () => {
    expect(verifyPurchase(androidTx(playJson({ productId: undefined, productIds: ['premium'] })), EXPECTED)).toBe(true);
  });

  it('verifies a pending purchase with purchaseState 4', () => {
    expect(verifyPurchase(androidTx(playJson({ purchaseState: 4 }), { state: 'pending' }), EXPECTED)).toBe(true);
  });

  it.each([
    ['an invalid signature', androidTx(playJson(), {}, false)],
    ['another package in the JSON', androidTx(playJson({ packageName: 'com.example.other' }))],
    ['another module package name', androidTx(playJson(), {}, true, 'com.example.other')],
    ['another product in the JSON', androidTx(playJson({ productId: 'other' }))],
    ['productIds without premium', androidTx(playJson({ productId: undefined, productIds: ['other'] }))],
    ['purchaseState pending for a purchased state', androidTx(playJson({ purchaseState: 4 }))],
    ['purchaseState purchased for a pending state', androidTx(playJson(), { state: 'pending' })],
    ['a missing purchaseState', androidTx(playJson({ purchaseState: undefined }))],
    ['a revoked state (Play has none)', androidTx(playJson(), { state: 'revoked' })],
    ['malformed JSON', androidTx('{not json')],
    ['a JSON array', androidTx('[]')],
    ['JSON null', androidTx('null')],
  ])('rejects %s', (_name, tx) => {
    expect(verifyPurchase(tx, EXPECTED)).toBe(false);
  });

  it('rejects a tampered JSON even when the signature flag is valid', () => {
    const tampered = androidTx(playJson({ packageName: 'com.attacker', productId: 'premium' }), {}, true);
    expect(verifyPurchase(tampered, EXPECTED)).toBe(false);
  });

  it('rejects a transaction for another product', () => {
    expect(verifyPurchase(androidTx(playJson(), { productId: 'other' }), EXPECTED)).toBe(false);
  });

  it('needs the expected package name when one is given', () => {
    expect(verifyPurchase(androidTx(), { productId: 'premium', packageName: 'com.example.other' })).toBe(false);
    expect(verifyPurchase(androidTx(), { productId: 'premium' })).toBe(true);
  });
});

describe('verifyPurchase: Apple and fake', () => {
  it('needs platformVerified and the product ID on Apple', () => {
    const apple = (platformVerified: boolean, productId = 'premium') => fakeTx({ productId, evidence: { kind: 'apple', platformVerified } });
    expect(verifyPurchase(apple(true), EXPECTED)).toBe(true);
    expect(verifyPurchase(apple(false), EXPECTED)).toBe(false);
    expect(verifyPurchase(apple(true, 'other'), EXPECTED)).toBe(false);
  });

  it('uses the fake verified flag', () => {
    expect(verifyPurchase(fakeTx(), EXPECTED)).toBe(true);
    expect(verifyPurchase(fakeTx({ verified: false }), EXPECTED)).toBe(false);
  });
});

describe('classifyQuery (data-model.md § QueryResult)', () => {
  const ok = (...transactions: ReturnType<typeof fakeTx>[]) => ({ ok: true as const, transactions });

  it('owned wins over pending and revoked', () => {
    const owned = fakeTx({ token: 'p' });
    expect(classifyQuery(ok(fakeTx({ state: 'pending' }), fakeTx({ state: 'revoked' }), owned), EXPECTED)).toEqual({ kind: 'owned', transaction: owned });
  });

  it('pending only with no purchased', () => {
    const pending = fakeTx({ state: 'pending' });
    expect(classifyQuery(ok(pending), EXPECTED)).toEqual({ kind: 'pending', transaction: pending });
  });

  it('revoked only with a verified revocation and no verified purchase', () => {
    expect(classifyQuery(ok(fakeTx({ state: 'revoked' })), EXPECTED)).toEqual({ kind: 'revoked' });
    expect(classifyQuery(ok(fakeTx({ state: 'revoked', verified: false })), EXPECTED)).toEqual({ kind: 'not-owned' });
    expect(classifyQuery(ok(fakeTx({ state: 'revoked' }), fakeTx({ verified: false })), EXPECTED)).toEqual({ kind: 'revoked' });
  });

  it.each([
    ['empty', ok()],
    ['unverified only', ok(fakeTx({ verified: false }))],
    ['another product', ok(fakeTx({ productId: 'other' }))],
  ])('%s is not owned (A2)', (_name, result) => {
    expect(classifyQuery(result, EXPECTED)).toEqual({ kind: 'not-owned' });
  });
});
