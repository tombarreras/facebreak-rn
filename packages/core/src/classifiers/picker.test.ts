import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import * as core from '../index.ts';
import { AGE } from './age.ts';
import { CATALOGUE } from './catalogue.ts';
import type { Catalogue } from './definition.ts';
import type { EntitlementStatus } from './entitlements.ts';
import { lockedIds, NOTHING_LOCKED, premiumEntitlements } from './entitlements.ts';
import { chooseClassifier, pickerEntries } from './picker.ts';

const catalogue: Catalogue = [AGE, { ...AGE, id: 'top', fixedName: 'Top' }, { ...AGE, id: 'locked', fixedName: 'Locked', tier: 'premium' }];
const entitlements = lockedIds(['locked']);
const status = (s: EntitlementStatus) => premiumEntitlements({ get: () => s, subscribe: () => () => undefined }, CATALOGUE);

describe('pickerEntries (contracts/classifiers.md § Picker)', () => {
  it('keeps catalogue order and marks the selection', () => {
    const entries = pickerEntries(catalogue, NOTHING_LOCKED, 'top', EN);
    expect(entries.map((e) => e.id)).toEqual(['age', 'top', 'locked']);
    expect(entries.map((e) => e.selected)).toEqual([false, true, false]);
  });

  it('shows plain names and marks locked premium entries with "<name>, premium" (D2, A-3)', () => {
    const entries = pickerEntries(catalogue, entitlements, 'age', EN);
    expect(entries[0]).toEqual({ id: 'age', name: 'Age', premium: false, accessibilityLabel: 'Age', locked: false, selected: true });
    expect(entries[2]).toEqual({ id: 'locked', name: 'Locked', premium: true, accessibilityLabel: 'Locked, premium', locked: true, selected: false });
    for (const e of pickerEntries(CATALOGUE, status('free'), 'age', EN)) expect(e.name.startsWith('* ')).toBe(false);
  });

  it('marks Ancestry and Character Flaws for free and pending users, and nothing for premium users', () => {
    for (const s of ['free', 'pending'] as const) {
      const entries = pickerEntries(CATALOGUE, status(s), 'age', EN);
      expect(entries.filter((e) => e.premium).map((e) => e.id)).toEqual(['ancestry', 'character-flaws']);
      expect(entries.find((e) => e.id === 'ancestry')?.accessibilityLabel).toBe('Ancestry, premium');
      expect(entries.find((e) => e.id === 'character-flaws')?.accessibilityLabel).toBe('Character Flaws, premium');
    }
    const premium = pickerEntries(CATALOGUE, status('premium'), 'age', EN);
    expect(premium.some((e) => e.premium || e.locked)).toBe(false);
    expect(premium.find((e) => e.id === 'ancestry')?.accessibilityLabel).toBe('Ancestry');
  });

  it('builds the premium label from the picker.premiumLabel message with {name} (008 FR-015)', () => {
    const fake = ((key: string, params?: Readonly<Record<string, string | number>>) => (key === 'picker.premiumLabel' ? `P(${String(params?.name)})` : EN(key as never))) as typeof EN;
    expect(pickerEntries(catalogue, entitlements, 'age', fake)[2]?.accessibilityLabel).toBe('P(Locked)');
  });

  it('no longer exports PREMIUM_MARKER', () => {
    expect('PREMIUM_MARKER' in core).toBe(false);
  });
});

describe('chooseClassifier (FR-005)', () => {
  it('selects an unlocked entry', () => {
    expect(chooseClassifier('age', 'top', entitlements)).toEqual({ selectedId: 'top', openPremium: false });
  });

  it('keeps the current selection and opens premium for a locked entry', () => {
    expect(chooseClassifier('age', 'locked', entitlements)).toEqual({ selectedId: 'age', openPremium: true });
  });

  it('a locked choice opens premium with the chosen ID (006 research §9)', () => {
    const opened: (string | undefined)[] = [];
    const openPremium: core.OpenPremium = (requestedId) => opened.push(requestedId);
    const result = chooseClassifier('age', 'locked', entitlements);
    if (result.openPremium) openPremium('locked');
    openPremium();
    expect(opened).toEqual(['locked', undefined]);
  });

  it('keeps the current ID when the current entry is chosen again', () => {
    expect(chooseClassifier('age', 'age', entitlements)).toEqual({ selectedId: 'age', openPremium: false });
  });
});
