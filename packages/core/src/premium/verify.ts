// Purchase verification decisions (006 research §5, A-13, A2; FR-018). The native module reports
// facts (the RSA result, StoreKit's verification); the core checks the signed content.
import type { QueryResult, StoreTransaction } from './store-port.ts';

export interface ExpectedPurchase {
  readonly productId: string;
  /** The app's package name; when set, the signed Play JSON must name it too. */
  readonly packageName?: string;
}

/** Play purchaseState values in the signed JSON. */
const PLAY_PURCHASE_STATE: Readonly<Record<string, number>> = { purchased: 0, pending: 4 };

function androidJsonMatches(tx: StoreTransaction, json: string, packageName: string, expected: ExpectedPurchase): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return false;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
  const data = parsed as Record<string, unknown>;
  if (typeof data.packageName !== 'string' || data.packageName !== packageName) return false;
  if (expected.packageName !== undefined && data.packageName !== expected.packageName) return false;
  const productIds = Array.isArray(data.productIds) ? data.productIds : [];
  if (data.productId !== expected.productId && !productIds.includes(expected.productId)) return false;
  const state = PLAY_PURCHASE_STATE[tx.state];
  return state !== undefined && data.purchaseState === state;
}

/** True when the transaction is a genuine purchase of the expected product (FR-018). */
export function verifyPurchase(tx: StoreTransaction, expected: ExpectedPurchase): boolean {
  if (tx.productId !== expected.productId) return false;
  const evidence = tx.evidence;
  switch (evidence.kind) {
    case 'android':
      return evidence.signatureValid && androidJsonMatches(tx, evidence.originalJson, evidence.packageName, expected);
    case 'apple':
      return evidence.platformVerified;
    case 'fake':
      return evidence.verified;
    default:
      return false;
  }
}

export type QueryClassification =
  | { readonly kind: 'owned'; readonly transaction: StoreTransaction }
  | { readonly kind: 'pending'; readonly transaction: StoreTransaction }
  | { readonly kind: 'revoked' }
  | { readonly kind: 'not-owned' };

/**
 * What a successful query says (data-model.md § QueryResult): a verified purchase wins; pending only
 * without one; revoked only with a verified revocation and no purchase; anything else, including
 * unverified purchases only, is not owned (A2).
 */
export function classifyQuery(result: Extract<QueryResult, { ok: true }>, expected: ExpectedPurchase): QueryClassification {
  const verified = result.transactions.filter((tx) => verifyPurchase(tx, expected));
  const purchased = verified.find((tx) => tx.state === 'purchased');
  if (purchased) return { kind: 'owned', transaction: purchased };
  const pending = verified.find((tx) => tx.state === 'pending');
  if (pending) return { kind: 'pending', transaction: pending };
  if (verified.some((tx) => tx.state === 'revoked')) return { kind: 'revoked' };
  return { kind: 'not-owned' };
}
