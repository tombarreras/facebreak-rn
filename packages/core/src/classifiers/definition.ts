// Classifier catalogue entry (contracts/catalogue.md § Catalogue; data-model.md ClassifierDefinition).
// 003 owns the full catalogue; 002 ships Age only.
import type { MessageKey, Messages } from '../i18n/messages.ts';
import type { CropMode, ModelName } from '../models/model-names.ts';

/** Scores per label (0..1), in model label order. */
export type Scores = Readonly<Record<string, number>>;

export interface ClassifierModel {
  readonly model: ModelName;
  readonly cropMode: CropMode;
}

export interface ClassifierDefinition {
  /** Stable ID, e.g. 'age'; what 003 saves. */
  readonly id: string;
  /** Localized name. */
  readonly nameKey: MessageKey;
  /** A fixed, untranslated name that replaces nameKey; only test catalogues use it. */
  readonly fixedName?: string;
  readonly models: readonly ClassifierModel[];
  /** The drawn box and the crop (FR-014). */
  readonly primaryCropMode: CropMode;
  /** Labels kept per classification before averaging, e.g. Emotions 2 (FR-039). */
  readonly topLabels?: number;
  /** The display rule: result lines from the averaged scores of each model. */
  display(averaged: ReadonlyMap<ModelName, Scores>, messages: Messages): string[];
}

/** Picker order (FR-027). */
export type Catalogue = readonly ClassifierDefinition[];

/** The selection when nothing is saved (FR-027, 003 FR-034). */
export const DEFAULT_CLASSIFIER_ID = 'age';

/** The catalogue entry with this ID, or undefined. */
export function findClassifier(catalogue: Catalogue, id: string): ClassifierDefinition | undefined {
  return catalogue.find((c) => c.id === id);
}

/** The display name of a classifier. */
export function classifierName(classifier: Pick<ClassifierDefinition, 'nameKey' | 'fixedName'>, messages: Messages): string {
  return classifier.fixedName ?? messages(classifier.nameKey);
}
