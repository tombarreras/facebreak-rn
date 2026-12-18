// The hair-color classifier (FR-004, FR-006, A.7). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { hairColorLines } from './rules/hair-color.ts';

export const HAIR_COLOR: ClassifierDefinition = {
  id: 'hair-color',
  nameKey: 'classifier.hair-color',
  tier: 'free',
  models: [{ model: 'HairColorModel8', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: false,
  display: (averaged, ctx) => hairColorLines(toScoreVector('HairColorModel8', averaged.get('HairColorModel8')), ctx),
};
