import { describe, expect, it } from '@jest/globals';

import { OUTCOME_MESSAGES, outcomeForFailure, PURCHASE_OUTCOMES, RESTORE_MESSAGES } from './outcomes.ts';

describe('outcomeForFailure (A5, FR-016)', () => {
  it.each([
    ['canceled', 'canceled'],
    ['declined', 'declined'],
    ['already-owned', 'already-owned'],
    ['unavailable', 'unavailable'],
    ['network', 'error'],
    ['service', 'error'],
    ['unknown', 'error'],
  ] as const)('%s → %s', (failure, outcome) => {
    expect(outcomeForFailure(failure)).toBe(outcome);
  });
});

describe('OUTCOME_MESSAGES (data-model.md § PurchaseOutcome)', () => {
  it('gives each of the eight outcomes its message key and tone', () => {
    expect(OUTCOME_MESSAGES).toEqual({
      success: { key: 'premium.outcome.success', tone: 'celebratory' },
      pending: { key: 'premium.outcome.pending', tone: 'info' },
      canceled: { key: 'premium.outcome.canceled', tone: 'neutral' },
      declined: { key: 'premium.outcome.declined', tone: 'error' },
      error: { key: 'premium.outcome.error', tone: 'error' },
      'already-owned': { key: 'premium.outcome.alreadyOwned', tone: 'success' },
      'verification-failed': { key: 'premium.outcome.unverified', tone: 'error' },
      unavailable: { key: 'premium.outcome.unavailable', tone: 'error' },
    });
    expect(Object.keys(OUTCOME_MESSAGES).sort()).toEqual([...PURCHASE_OUTCOMES].sort());
  });

  it('maps the restore results', () => {
    expect(RESTORE_MESSAGES.restored.key).toBe('premium.restore.found');
    expect(RESTORE_MESSAGES.none.key).toBe('premium.restore.none');
    expect(RESTORE_MESSAGES.unreachable.key).toBe('premium.restore.unreachable');
  });

  it('shares no message key between outcomes', () => {
    const keys = [...Object.values(OUTCOME_MESSAGES), ...Object.values(RESTORE_MESSAGES)].map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
