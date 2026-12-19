import { describe, expect, it } from '@jest/globals';

import { CHECKING_TIMEOUT_MS, ENTITLEMENT_RECORD_VERSION, NOT_OWNED_SESSIONS_TO_DOWNGRADE, PENDING_EXPIRY_MS, PREMIUM_PRODUCT_ID, QUERY_RETRY_MS } from './constants.ts';

describe('premium constants (data-model.md § Constants)', () => {
  it('has the contract values', () => {
    expect(PREMIUM_PRODUCT_ID).toBe('premium');
    expect(QUERY_RETRY_MS).toBe(60_000);
    expect(CHECKING_TIMEOUT_MS).toBe(10_000);
    expect(NOT_OWNED_SESSIONS_TO_DOWNGRADE).toBe(2);
    expect(PENDING_EXPIRY_MS).toBe(24 * 60 * 60 * 1000);
    expect(ENTITLEMENT_RECORD_VERSION).toBe(1);
  });
});
