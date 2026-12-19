// The fake store's script (006 data-model.md § FakeStoreScript; contracts/test-launch.md § New launch
// arguments; FR-031). Parsed here so every rule has a Jest test; used only by src/testing/fake-store.ts.
import type { EntitlementStatus } from '../classifiers/entitlements.ts';
import { QUERY_RETRY_MS } from './constants.ts';
import type { ProductDetails } from './store-port.ts';

export type FakeOwnership = 'none' | 'owned' | 'family' | 'pending';
export type QueryStep = { readonly result: 'ok' | 'fail'; readonly delayMs: number };
export type PurchaseStep = 'success' | 'pending' | 'canceled' | 'declined' | 'error' | 'already-owned' | 'unverified' | 'unavailable';
export type RestoreStep = 'auto' | 'found' | 'none' | 'error';

export const PURCHASE_STEPS: readonly PurchaseStep[] = ['success', 'pending', 'canceled', 'declined', 'error', 'already-owned', 'unverified', 'unavailable'];

export interface FakeStoreScript {
  readonly ownership: FakeOwnership;
  /** null = the product is unavailable. */
  readonly product: ProductDetails | null;
  /** One step per owned query; the last repeats. */
  readonly queries: readonly QueryStep[];
  /** One step per Purchase tap; the last repeats. */
  readonly purchases: readonly PurchaseStep[];
  readonly restore: RestoreStep;
  readonly acks: 'ok' | 'fail';
  readonly retryMs: number;
  /** The `entitlement` shorthand (A-15): the cache is written to match before the first frame. */
  readonly cacheSeed: EntitlementStatus | null;
}

export const DEFAULT_FAKE_STORE_SCRIPT: FakeStoreScript = {
  ownership: 'none',
  product: { price: '$1.99', currency: 'USD' },
  queries: [{ result: 'ok', delayMs: 0 }],
  purchases: ['success'],
  restore: 'auto',
  acks: 'ok',
  retryMs: QUERY_RETRY_MS,
  cacheSeed: null,
};

export class FakeStoreScriptError extends Error {
  readonly argument: string;
  constructor(argument: string, message: string) {
    super(message);
    this.name = 'FakeStoreScriptError';
    this.argument = argument;
  }
}

export type FakeStoreArgs = Readonly<Record<string, string | undefined>>;

function value(args: FakeStoreArgs, name: string): string | undefined {
  const raw = args[name]?.trim();
  return raw === undefined || raw === '' ? undefined : raw;
}

function oneOf<T extends string>(args: FakeStoreArgs, name: string, allowed: readonly T[]): T | undefined {
  const raw = value(args, name);
  if (raw === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(raw)) throw new FakeStoreScriptError(name, `expected ${allowed.join(', ')} (got "${raw}")`);
  return raw as T;
}

function list(args: FakeStoreArgs, name: string): string[] | undefined {
  const raw = value(args, name);
  if (raw === undefined) return undefined;
  const items = raw.split(',').map((item) => item.trim());
  if (items.some((item) => item === '')) throw new FakeStoreScriptError(name, `a list must not have empty steps (got "${raw}")`);
  return items;
}

function queries(args: FakeStoreArgs): QueryStep[] | undefined {
  const items = list(args, 'storeQuery');
  if (!items) return undefined;
  const steps: QueryStep[] = [];
  let delayMs = 0;
  for (const item of items) {
    const delay = /^delay:(\d{1,6})$/.exec(item);
    if (delay) {
      delayMs += Number(delay[1]);
      continue;
    }
    if (item !== 'ok' && item !== 'fail') throw new FakeStoreScriptError('storeQuery', `expected ok, fail or delay:<ms> (got "${item}")`);
    steps.push({ result: item, delayMs });
    delayMs = 0;
  }
  if (steps.length === 0 || delayMs > 0) throw new FakeStoreScriptError('storeQuery', 'a delay must be followed by ok or fail');
  return steps;
}

function purchases(args: FakeStoreArgs): PurchaseStep[] | undefined {
  const items = list(args, 'storePurchase');
  if (!items) return undefined;
  return items.map((item) => {
    if (!(PURCHASE_STEPS as readonly string[]).includes(item)) throw new FakeStoreScriptError('storePurchase', `expected ${PURCHASE_STEPS.join(', ')} (got "${item}")`);
    return item as PurchaseStep;
  });
}

function price(args: FakeStoreArgs): ProductDetails | undefined {
  const raw = value(args, 'storePrice');
  if (raw === undefined) return undefined;
  const comma = raw.lastIndexOf(',');
  const amount = comma > 0 ? raw.slice(0, comma).trim() : '';
  const currency = comma > 0 ? raw.slice(comma + 1).trim() : '';
  if (amount === '' || !/^[A-Z]{3}$/.test(currency)) throw new FakeStoreScriptError('storePrice', `expected "<price>,<currency>" such as "$1.99,USD" (got "${raw}")`);
  return { price: amount, currency };
}

function retryMs(args: FakeStoreArgs): number | undefined {
  const raw = value(args, 'storeRetrySeconds');
  if (raw === undefined) return undefined;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!(seconds >= 1 && seconds <= 600)) throw new FakeStoreScriptError('storeRetrySeconds', `expected a whole number of seconds from 1 to 600 (got "${raw}")`);
  return seconds * 1000;
}

const SHORTHAND_OWNERSHIP: Readonly<Record<EntitlementStatus, FakeOwnership>> = { free: 'none', pending: 'pending', premium: 'owned' };

/** Parses the store launch arguments; explicit `store*` arguments win over the `entitlement` shorthand. */
export function parseFakeStoreScript(args: FakeStoreArgs): FakeStoreScript {
  const shorthand = oneOf<EntitlementStatus>(args, 'entitlement', ['free', 'pending', 'premium']);
  const ownership = oneOf<FakeOwnership>(args, 'storeOwned', ['none', 'owned', 'family', 'pending']) ?? (shorthand ? SHORTHAND_OWNERSHIP[shorthand] : DEFAULT_FAKE_STORE_SCRIPT.ownership);
  const availability = oneOf(args, 'storeProduct', ['available', 'unavailable'] as const) ?? 'available';
  const details = price(args) ?? DEFAULT_FAKE_STORE_SCRIPT.product;
  return {
    ownership,
    product: availability === 'available' ? details : null,
    queries: queries(args) ?? DEFAULT_FAKE_STORE_SCRIPT.queries,
    purchases: purchases(args) ?? DEFAULT_FAKE_STORE_SCRIPT.purchases,
    restore: oneOf<RestoreStep>(args, 'storeRestore', ['auto', 'found', 'none', 'error']) ?? DEFAULT_FAKE_STORE_SCRIPT.restore,
    acks: oneOf(args, 'storeAck', ['ok', 'fail'] as const) ?? DEFAULT_FAKE_STORE_SCRIPT.acks,
    retryMs: retryMs(args) ?? DEFAULT_FAKE_STORE_SCRIPT.retryMs,
    cacheSeed: shorthand ?? null,
  };
}
