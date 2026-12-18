// The Physical Features classifier (FR-004, FR-006, A.9): four models on one shoulders crop. The rule
// is in rules/physical-features.ts.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { physicalFeaturesLines } from './rules/physical-features.ts';

export const PHYSICAL_FEATURES: ClassifierDefinition = {
  id: 'physical-features',
  nameKey: 'classifier.physical-features',
  tier: 'free',
  models: [
    { model: 'HeadwearModel3', cropMode: 'shoulders' },
    { model: 'EyebrowsModel', cropMode: 'shoulders' },
    { model: 'JawModel5', cropMode: 'shoulders' },
    { model: 'FeaturesFaceModel5', cropMode: 'shoulders' },
  ],
  primaryCropMode: 'shoulders',
  gendered: false,
  display: (averaged, ctx) =>
    physicalFeaturesLines(
      {
        headwear: toScoreVector('HeadwearModel3', averaged.get('HeadwearModel3')),
        eyebrows: toScoreVector('EyebrowsModel', averaged.get('EyebrowsModel')),
        jaw: toScoreVector('JawModel5', averaged.get('JawModel5')),
        face: toScoreVector('FeaturesFaceModel5', averaged.get('FeaturesFaceModel5')),
      },
      ctx,
    ),
};
