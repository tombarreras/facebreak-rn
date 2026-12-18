// The hair-style classifier (FR-004, FR-006, A.8). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { hairStyleLines } from './rules/hair-style.ts';

export const HAIR_STYLE: ClassifierDefinition = {
  id: 'hair-style',
  nameKey: 'classifier.hair-style',
  tier: 'free',
  models: [{ model: 'HairStyleModel4', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: false,
  display: (averaged, ctx) => hairStyleLines(toScoreVector('HairStyleModel4', averaged.get('HairStyleModel4')), ctx),
};
