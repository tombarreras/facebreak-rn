// The eye-color classifier (FR-004, FR-006, A.5). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { eyeColorLines } from './rules/eye-color.ts';

export const EYE_COLOR: ClassifierDefinition = {
  id: 'eye-color',
  nameKey: 'classifier.eye-color',
  tier: 'free',
  models: [{ model: 'EyeColorModel3', cropMode: 'eyes' }],
  primaryCropMode: 'eyes',
  gendered: false,
  display: (averaged, ctx) => eyeColorLines(toScoreVector('EyeColorModel3', averaged.get('EyeColorModel3')), ctx),
};
