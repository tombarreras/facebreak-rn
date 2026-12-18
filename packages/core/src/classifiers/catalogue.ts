// The classifier catalogue (FR-001 to FR-004; data-model.md § The catalogue), in picker order.
import type { ModelName } from '../models/model-names.ts';
import { AGE } from './age.ts';
import { ANCESTRY } from './ancestry.ts';
import { CHARACTER } from './character.ts';
import { CHARACTER_FLAWS } from './character-flaws.ts';
import type { Catalogue, ClassifierDefinition } from './definition.ts';
import { EMOTIONS } from './emotions.ts';
import { EYE_COLOR } from './eye-color.ts';
import { FACE_SHAPE } from './face-shape.ts';
import { GENDER } from './gender.ts';
import { HAIR_COLOR } from './hair-color.ts';
import { HAIR_STYLE } from './hair-style.ts';
import { PHYSICAL_FEATURES } from './physical-features.ts';

export const CATALOGUE: Catalogue = [ANCESTRY, AGE, CHARACTER, CHARACTER_FLAWS, EMOTIONS, EYE_COLOR, FACE_SHAPE, GENDER, HAIR_COLOR, HAIR_STYLE, PHYSICAL_FEATURES];

/** The model that chooses the gender form (FR-026). */
export const GENDER_FORM_MODEL: ModelName = 'GenderModel2';

/**
 * The models the live screen loads for a classifier: its own, plus GenderModel2 when the classifier
 * is gendered and the locale is gendered (FR-026), without duplicates.
 */
export function modelsToLoad(classifier: ClassifierDefinition, genderedLocale: boolean): ModelName[] {
  const models = classifier.models.map((m) => m.model);
  if (genderedLocale && classifier.gendered && !models.includes(GENDER_FORM_MODEL)) models.push(GENDER_FORM_MODEL);
  return models;
}
