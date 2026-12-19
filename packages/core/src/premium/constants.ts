// Premium constants (006 data-model.md § Constants). The only place the store product ID is written
// (tests/repo/premium-privacy.test.ts).

/** The one non-consumable product on both stores (FR-001, constitution). */
export const PREMIUM_PRODUCT_ID = 'premium';

/** FR-012: retry interval while pending, after a failed query, or while product details are missing. */
export const QUERY_RETRY_MS = 60_000;

/** Spec Edge Cases "checking": the Premium screen shows "checking" at most this long on a first launch. */
export const CHECKING_TIMEOUT_MS = 10_000;

/** FR-008: consecutive launches with a not-owned answer that remove premium. */
export const NOT_OWNED_SESSIONS_TO_DOWNGRADE = 2;

/** Research A-9: on a store that cannot list pending purchases, pending ends after this long. */
export const PENDING_EXPIRY_MS = 24 * 3_600_000;

/** Research §6: the entitlement.json format version. */
export const ENTITLEMENT_RECORD_VERSION = 1;
