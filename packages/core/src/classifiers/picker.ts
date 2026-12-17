// Classifier picker rules (FR-027 to FR-029; contracts/catalogue.md § Entitlements, § Premium entry
// point; data-model.md PickerEntry).
import type { Messages } from '../i18n/messages.ts';
import type { Catalogue } from './definition.ts';
import { classifierName } from './definition.ts';
import type { Entitlements } from './entitlements.ts';

/** The marker of a locked classifier's name (native "* " until 003 FR-003 defines it). */
export const PREMIUM_MARKER = '* ';

export interface PickerEntry {
  readonly id: string;
  /** Visible name; locked entries carry PREMIUM_MARKER. */
  readonly name: string;
  /** Screen-reader label: the name, and ", locked, premium" when locked (FR-028). */
  readonly accessibilityLabel: string;
  readonly locked: boolean;
  readonly selected: boolean;
}

/** The premium entry point (owned by 006). */
export type OpenPremium = () => void;

/** The picker list: catalogue order, current selection marked, locked entries marked. */
export function pickerEntries(catalogue: Catalogue, entitlements: Entitlements, selectedId: string, messages: Messages): PickerEntry[] {
  return catalogue.map((classifier) => {
    const plain = classifierName(classifier, messages);
    const locked = entitlements.isLocked(classifier.id);
    return {
      id: classifier.id,
      name: locked ? `${PREMIUM_MARKER}${plain}` : plain,
      accessibilityLabel: locked ? `${plain}, ${messages('picker.locked')}` : plain,
      locked,
      selected: classifier.id === selectedId,
    };
  });
}

/**
 * The result of choosing `chosenId` while `currentId` is selected (FR-029): a locked entry keeps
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
