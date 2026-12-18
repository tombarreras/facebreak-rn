// The face-shape classifier (FR-004, FR-006, A.6). The rule is in rules/.
import type { ClassifierDefinition } from './definition.ts';
import { toScoreVector } from './rules/common.ts';
import { faceShapeLines } from './rules/face-shape.ts';

export const FACE_SHAPE: ClassifierDefinition = {
  id: 'face-shape',
  nameKey: 'classifier.face-shape',
  tier: 'free',
  models: [{ model: 'FaceShapeModel1000d', cropMode: 'face' }],
  primaryCropMode: 'face',
  gendered: false,
  display: (averaged, ctx) => faceShapeLines(toScoreVector('FaceShapeModel1000d', averaged.get('FaceShapeModel1000d')), ctx),
};
