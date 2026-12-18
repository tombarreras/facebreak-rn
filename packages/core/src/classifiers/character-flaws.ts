// The character-flaws classifier (FR-004, FR-006, A.3). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { characterLines } from './rules/character.ts';
import { toScoreVector } from './rules/common.ts';

export const CHARACTER_FLAWS: ClassifierDefinition = {
  id: 'character-flaws',
  nameKey: 'classifier.character-flaws',
  tier: 'premium',
  models: [{ model: 'CharacterFlawsModel3', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: true,
  display: (averaged, ctx) => characterLines(toScoreVector('CharacterFlawsModel3', averaged.get('CharacterFlawsModel3')), ctx, 'character-flaws'),
};
