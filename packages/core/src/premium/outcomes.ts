// Purchase and restore outcomes (006 data-model.md § PurchaseOutcome; FR-014, FR-016, A5).
import type { AppMessageKey } from '../i18n/messages.ts';
import type { StoreFailure } from './store-port.ts';

export type PurchaseOutcome = 'success' | 'pending' | 'canceled' | 'declined' | 'error' | 'already-owned' | 'verification-failed' | 'unavailable';

export const PURCHASE_OUTCOMES: readonly PurchaseOutcome[] = ['success', 'pending', 'canceled', 'declined', 'error', 'already-owned', 'verification-failed', 'unavailable'];

/** How a message is styled: canceled is neutral, never an error (US4 AC1). */
export type MessageTone = 'celebratory' | 'success' | 'info' | 'neutral' | 'error';

export interface OutcomeMessage {
  readonly key: AppMessageKey;
  readonly tone: MessageTone;
}

export const OUTCOME_MESSAGES: Readonly<Record<PurchaseOutcome, OutcomeMessage>> = {
  success: { key: 'premium.outcome.success', tone: 'celebratory' },
  pending: { key: 'premium.outcome.pending', tone: 'info' },
  canceled: { key: 'premium.outcome.canceled', tone: 'neutral' },
  declined: { key: 'premium.outcome.declined', tone: 'error' },
  error: { key: 'premium.outcome.error', tone: 'error' },
  'already-owned': { key: 'premium.outcome.alreadyOwned', tone: 'success' },
  'verification-failed': { key: 'premium.outcome.unverified', tone: 'error' },
  unavailable: { key: 'premium.outcome.unavailable', tone: 'error' },
};

export type RestoreResult = 'restored' | 'none' | 'unreachable';

export const RESTORE_MESSAGES: Readonly<Record<RestoreResult, OutcomeMessage>> = {
  restored: { key: 'premium.restore.found', tone: 'success' },
  none: { key: 'premium.restore.none', tone: 'info' },
  unreachable: { key: 'premium.restore.unreachable', tone: 'error' },
};

/** A5: network, service and unknown failures are all "error". */
export function outcomeForFailure(failure: StoreFailure): PurchaseOutcome {
  switch (failure) {
    case 'canceled':
    case 'declined':
    case 'already-owned':
    case 'unavailable':
      return failure;
    default:
      return 'error';
  }
}
