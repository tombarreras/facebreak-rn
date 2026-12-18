// The ancestry classifier (FR-004, FR-006, A.1). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { ancestryLines } from './rules/ancestry.ts';
import { toScoreVector } from './rules/common.ts';

export const ANCESTRY: ClassifierDefinition = {
  id: 'ancestry',
  nameKey: 'classifier.ancestry',
  tier: 'premium',
  models: [{ model: 'AncestryModel9', cropMode: 'face' }],
  primaryCropMode: 'face',
  gendered: false,
  display: (averaged, ctx) => ancestryLines(toScoreVector('AncestryModel9', averaged.get('AncestryModel9')), ctx),
};
