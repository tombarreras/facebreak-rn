// Classifier picker rules (003 contracts/classifiers.md § Picker; 002 FR-027 to FR-029; data-model.md
// PickerEntry).
import type { Messages } from '../i18n/messages.ts';
import type { Catalogue } from './definition.ts';
import { classifierName } from './definition.ts';
import type { Entitlements } from './entitlements.ts';

export interface PickerEntry {
  readonly id: string;
  /** The plain localized name (D2: no "* " prefix). */
  readonly name: string;
  /** Show the crown marker: a locked premium entry (FR-003). */
  readonly premium: boolean;
  /** "<name>, premium" when premium, else the name (FR-003, research A-3). */
  readonly accessibilityLabel: string;
  readonly locked: boolean;
  readonly selected: boolean;
}

/**
 * The premium entry point (006 research §9): a locked classifier passes its ID so the Premium screen
 * can select it after a purchase (FR-028); the indicator and Settings pass none.
 */
export type OpenPremium = (requestedId?: string) => void;

/** The picker list: catalogue order, current selection marked, locked entries marked premium. */
export function pickerEntries(catalogue: Catalogue, entitlements: Entitlements, selectedId: string, messages: Messages): PickerEntry[] {
  return catalogue.map((classifier) => {
    const name = classifierName(classifier, messages);
    const locked = entitlements.isLocked(classifier.id);
    const premium = locked && classifier.tier === 'premium';
    return {
      id: classifier.id,
      name,
      premium,
      accessibilityLabel: premium ? messages('picker.premiumLabel', { name }) : name,
      locked,
      selected: classifier.id === selectedId,
    };
  });
}

/**
 * The result of choosing `chosenId` while `currentId` is selected (FR-005): a locked entry keeps
 * the current selection and opens the premium entry point.
 */
export function chooseClassifier(
  currentId: string,
  chosenId: string,
  entitlements: Entitlements,
): { readonly selectedId: string; readonly openPremium: boolean } {
  if (entitlements.isLocked(chosenId)) return { selectedId: currentId, openPremium: true };
  return { selectedId: chosenId, openPremium: false };
}
