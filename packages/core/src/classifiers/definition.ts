// Classifier catalogue entry (003 contracts/classifiers.md § Catalogue; data-model.md
// ClassifierDefinition).
import type { MessageKey, Messages } from '../i18n/messages.ts';
import type { CropMode, ModelName } from '../models/model-names.ts';
import type { DisplayContext } from './rules/common.ts';

/** Scores per label (0..1). */
export type Scores = Readonly<Record<string, number>>;

/** The eleven classifiers' IDs (data-model.md ClassifierDefinition.id); what FR-033 saves. */
export type ClassifierId =
  | 'ancestry'
  | 'age'
  | 'character'
  | 'character-flaws'
  | 'emotions'
  | 'eye-color'
  | 'face-shape'
  | 'gender'
  | 'hair-color'
  | 'hair-style'
  | 'physical-features';

export interface ClassifierModel {
  readonly model: ModelName;
  readonly cropMode: CropMode;
}

export type ClassifierTier = 'free' | 'premium';

export interface ClassifierDefinition {
  /** Stable ID: a ClassifierId in CATALOGUE, free-form in test catalogues. */
  readonly id: string;
  /** Localized name. */
  readonly nameKey: MessageKey;
  /** A fixed, untranslated name that replaces nameKey; only test catalogues use it. */
  readonly fixedName?: string;
  /** Premium: ancestry and character-flaws only (FR-003). */
  readonly tier: ClassifierTier;
  readonly models: readonly ClassifierModel[];
  /** The drawn box and the crop of every model (FR-006, FR-007). */
  readonly primaryCropMode: CropMode;
  /** Labels kept per classification before averaging, e.g. Emotions 2 (002 FR-039). */
  readonly topLabels?: number;
  /** Uses masculine/feminine strings (FR-026): Character, Character Flaws, Emotions, Gender. */
  readonly gendered: boolean;
  /** The display rule: result lines from the averaged scores of each model. */
  display(averaged: ReadonlyMap<ModelName, Scores>, ctx: DisplayContext): string[];
}

/** Picker order (FR-002). */
export type Catalogue = readonly ClassifierDefinition[];

/** The selection when nothing is saved (FR-034). */
export const DEFAULT_CLASSIFIER_ID = 'age';

/** The catalogue entry with this ID, or undefined. */
export function findClassifier(catalogue: Catalogue, id: string): ClassifierDefinition | undefined {
  return catalogue.find((c) => c.id === id);
}

/** The display name of a classifier. */
export function classifierName(classifier: Pick<ClassifierDefinition, 'nameKey' | 'fixedName'>, messages: Messages): string {
  return classifier.fixedName ?? messages(classifier.nameKey);
}

/**
 * The screen-reader text of a result: classifier name and lines as one localized message
 * (008 FR-015: `a11y.result` and `a11y.lineSeparator`, no sentence built in code).
 */
export function accessibleResult(name: string, lines: readonly string[], messages: Messages): string {
  return messages('a11y.result', { classifier: name, lines: lines.join(messages('a11y.lineSeparator')) });
}
