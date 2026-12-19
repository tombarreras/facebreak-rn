// Derived views for the indicator and the Premium screen (006 data-model.md § Derived views; FR-020
// to FR-022). The UI renders these and decides nothing.
import type { EntitlementStatus } from '../classifiers/entitlements.ts';
import type { AppMessageKey, Messages } from '../i18n/messages.ts';
import { CHECKING_TIMEOUT_MS } from './constants.ts';
import type { EntitlementState, ScreenMessage } from './reducer.ts';
import { isProductDetails } from './reducer.ts';
import type { ProductDetails } from './store-port.ts';

/** FR-020: exactly three states; no "checking" on the indicator. */
export interface IndicatorView {
  readonly status: EntitlementStatus;
  readonly icon: 'free' | 'pending' | 'premium';
  readonly labelKey: AppMessageKey;
}

export function indicatorView(state: Pick<EntitlementState, 'status'>): IndicatorView {
  const status = state.status;
  return { status, icon: status, labelKey: `indicator.${status}` };
}

export type ScreenStatus = EntitlementStatus | 'checking';
export type PurchaseDisabledReason = 'premium' | 'pending' | 'unavailable' | 'busy';

export interface PremiumScreenView {
  readonly status: ScreenStatus;
  readonly statusKey: AppMessageKey;
  readonly descriptionKey: AppMessageKey;
  readonly product: ProductDetails | null;
  readonly purchase: { readonly enabled: boolean; readonly reason: PurchaseDisabledReason | null; readonly reasonKey: AppMessageKey | null };
  readonly restore: { readonly visible: boolean; readonly busy: boolean; readonly enabled: boolean };
  readonly message: ScreenMessage | null;
}

/** "Checking" only with no cache, no store answer yet and less than 10 s since start. */
export function screenStatus(state: Pick<EntitlementState, 'record' | 'answered' | 'startedAtMs' | 'status'>, nowMs: number): ScreenStatus {
  if (state.record === null && !state.answered && nowMs - state.startedAtMs < CHECKING_TIMEOUT_MS) return 'checking';
  return state.status;
}

function disabledReason(state: EntitlementState): PurchaseDisabledReason | null {
  if (state.status === 'premium') return 'premium';
  if (state.status === 'pending') return 'pending';
  if (state.busy !== null) return 'busy';
  if (!isProductDetails(state.product)) return 'unavailable';
  return null;
}

export function premiumScreenView(state: EntitlementState, nowMs: number): PremiumScreenView {
  const status = screenStatus(state, nowMs);
  const reason = disabledReason(state);
  return {
    status,
    statusKey: `premium.status.${status}`,
    descriptionKey: `premium.description.${state.status}`,
    product: isProductDetails(state.product) ? state.product : null,
    purchase: { enabled: reason === null, reason, reasonKey: reason === null ? null : `premium.disabled.${reason}` },
    restore: { visible: state.status !== 'premium', busy: state.busy === 'restore', enabled: state.busy === null },
    message: state.message,
  };
}

/** "{price} ({currency})" from the store's details, or "Unavailable". */
export function formatPrice(product: ProductDetails | null | 'loading', messages: Messages): string {
  if (product === null || product === 'loading') return messages('premium.price.unavailable');
  return messages('premium.price').replace('{price}', product.price).replace('{currency}', product.currency);
}
