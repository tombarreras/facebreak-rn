import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import { AGE } from './age.ts';
import type { Catalogue } from './definition.ts';
import { lockedIds, NOTHING_LOCKED } from './entitlements.ts';
import { chooseClassifier, pickerEntries } from './picker.ts';

const catalogue: Catalogue = [AGE, { ...AGE, id: 'top', fixedName: 'Top' }, { ...AGE, id: 'locked', fixedName: 'Locked' }];
const entitlements = lockedIds(['locked']);

describe('pickerEntries (FR-027, FR-028)', () => {
  it('keeps catalogue order and marks the selection', () => {
    const entries = pickerEntries(catalogue, NOTHING_LOCKED, 'top', EN);
    expect(entries.map((e) => e.id)).toEqual(['age', 'top', 'locked']);
    expect(entries.map((e) => e.selected)).toEqual([false, true, false]);
  });

  it('prefixes locked names with "* " and ends their accessibility label with ", locked, premium"', () => {
    const entries = pickerEntries(catalogue, entitlements, 'age', EN);
    expect(entries[0]).toEqual({ id: 'age', name: 'Age', accessibilityLabel: 'Age', locked: false, selected: true });
    expect(entries[2]).toEqual({ id: 'locked', name: '* Locked', accessibilityLabel: 'Locked, locked, premium', locked: true, selected: false });
  });
});

describe('chooseClassifier (FR-029)', () => {
  it('selects an unlocked entry', () => {
    expect(chooseClassifier('age', 'top', entitlements)).toEqual({ selectedId: 'top', openPremium: false });
  });

  it('keeps the current selection and opens premium for a locked entry', () => {
    expect(chooseClassifier('age', 'locked', entitlements)).toEqual({ selectedId: 'age', openPremium: true });
  });

  it('keeps the current ID when the current entry is chosen again', () => {
    expect(chooseClassifier('age', 'age', entitlements)).toEqual({ selectedId: 'age', openPremium: false });
  });
});
