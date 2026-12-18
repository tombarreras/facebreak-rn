// The gender classifier (FR-004, FR-006, A.4). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { genderLines } from './rules/top-two.ts';

export const GENDER: ClassifierDefinition = {
  id: 'gender',
  nameKey: 'classifier.gender',
  tier: 'free',
  models: [{ model: 'GenderModel2', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: true,
  display: (averaged, ctx) => genderLines(toScoreVector('GenderModel2', averaged.get('GenderModel2')), ctx),
};
