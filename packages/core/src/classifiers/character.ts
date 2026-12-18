// The character classifier (FR-004, FR-006, A.3). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { characterLines } from './rules/character.ts';
import { toScoreVector } from './rules/common.ts';

export const CHARACTER: ClassifierDefinition = {
  id: 'character',
  nameKey: 'classifier.character',
  tier: 'free',
  models: [{ model: 'CharacterModel4', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: true,
  display: (averaged, ctx) => characterLines(toScoreVector('CharacterModel4', averaged.get('CharacterModel4')), ctx, 'character'),
};
