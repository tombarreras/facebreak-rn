// The emotions classifier (FR-004, FR-006, A.4). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { emotionsLines } from './rules/top-two.ts';

export const EMOTIONS: ClassifierDefinition = {
  id: 'emotions',
  nameKey: 'classifier.emotions',
  tier: 'free',
  models: [{ model: 'EmotionsModel1600', cropMode: 'face' }],
  primaryCropMode: 'face',
  topLabels: 2,
  gendered: true,
  display: (averaged, ctx) => emotionsLines(toScoreVector('EmotionsModel1600', averaged.get('EmotionsModel1600')), ctx),
};
