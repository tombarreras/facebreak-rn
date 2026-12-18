// The Age classifier (FR-004, FR-006, A.2). The rule is in rules/age.ts.
import { ageLines } from './rules/age.ts';
import { toScoreVector } from './rules/common.ts';
import type { ClassifierDefinition } from './definition.ts';

export const AGE: ClassifierDefinition = {
  id: 'age',
  nameKey: 'classifier.age',
  tier: 'free',
  models: [{ model: 'AgeModel5', cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  gendered: false,
  display: (averaged, ctx) => ageLines(toScoreVector('AgeModel5', averaged.get('AgeModel5')), ctx),
};
