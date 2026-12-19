import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import type { EntitlementRecord } from './record.ts';
import type { EntitlementState } from './reducer.ts';
import { initialEntitlementState } from './reducer.ts';
import { formatPrice, indicatorView, premiumScreenView } from './views.ts';

const T0 = 1_000_000;
const PRODUCT = { price: '$1.99', currency: 'USD' };
const REC: EntitlementRecord = { version: 1, status: 'free', source: null, lastConfirmedAt: null, pendingSince: null, notOwnedSessions: 0, lastNotOwnedSession: null, ackDue: false };

function state(fields: Partial<EntitlementState> = {}): EntitlementState {
  return { ...initialEntitlementState(null, { nowMs: T0 }), product: PRODUCT, answered: true, ...fields };
}

describe('indicatorView (FR-020)', () => {
  it.each(['free', 'pending', 'premium'] as const)('%s → icon and label', (status) => {
    expect(indicatorView({ status })).toEqual({ status, icon: status, labelKey: `indicator.${status}` });
  });

  it('never shows checking', () => {
    expect(indicatorView(initialEntitlementState(null, { nowMs: T0 })).icon).toBe('free');
  });
});

describe('premiumScreenView status line', () => {
  it('checking with no record, no answer and under 10 s', () => {
    const fresh = state({ answered: false, startedAtMs: T0 });
    expect(premiumScreenView(fresh, T0 + 9_999).status).toBe('checking');
    expect(premiumScreenView(fresh, T0 + 9_999).statusKey).toBe('premium.status.checking');
  });

  it('the status at 10 s, after any answer, or with a record', () => {
    expect(premiumScreenView(state({ answered: false, startedAtMs: T0 }), T0 + 10_000).status).toBe('free');
    expect(premiumScreenView(state({ startedAtMs: T0 }), T0).status).toBe('free');
    expect(premiumScreenView(state({ answered: false, record: { ...REC, status: 'premium' }, status: 'premium' }), T0).status).toBe('premium');
  });

  it('the description follows the status', () => {
    expect(premiumScreenView(state({ status: 'pending' }), T0).descriptionKey).toBe('premium.description.pending');
  });
});

describe('premiumScreenView purchase and restore (FR-014, FR-022)', () => {
  it('enabled only for free + product + not busy', () => {
    expect(premiumScreenView(state(), T0).purchase).toEqual({ enabled: true, reason: null, reasonKey: null });
  });

  it.each([
    ['premium', { status: 'premium' as const }, 'premium'],
    ['pending', { status: 'pending' as const }, 'pending'],
    ['busy', { busy: 'purchase' as const }, 'busy'],
    ['no product', { product: null }, 'unavailable'],
    ['loading product', { product: 'loading' as const }, 'unavailable'],
  ])('%s → disabled with reason %s', (_name, fields, reason) => {
    const view = premiumScreenView(state(fields), T0);
    expect(view.purchase).toEqual({ enabled: false, reason, reasonKey: `premium.disabled.${reason}` });
  });

  it('restore is visible unless premium and busy while restoring', () => {
    expect(premiumScreenView(state(), T0).restore).toEqual({ visible: true, busy: false, enabled: true });
    expect(premiumScreenView(state({ status: 'premium' }), T0).restore.visible).toBe(false);
    expect(premiumScreenView(state({ busy: 'restore' }), T0).restore).toEqual({ visible: true, busy: true, enabled: false });
    expect(premiumScreenView(state({ busy: 'purchase' }), T0).restore.enabled).toBe(false);
  });
});

describe('formatPrice', () => {
  it('formats "{price} ({currency})"', () => {
    expect(formatPrice(PRODUCT, EN)).toBe('$1.99 (USD)');
  });

  it('is Unavailable for null or loading', () => {
    expect(formatPrice(null, EN)).toBe('Unavailable');
    expect(formatPrice('loading', EN)).toBe('Unavailable');
  });
});
