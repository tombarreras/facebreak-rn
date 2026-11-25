// The 14 shipped models (research §5.3), their crop modes (research A-10, from the native
// FaceBoundingBoxExpander) and premium flags (constitution).

export const MODEL_NAMES = [
  'AgeModel5',
  'AncestryModel9',
  'CharacterFlawsModel3',
  'CharacterModel4',
  'EmotionsModel1600',
  'EyeColorModel3',
  'EyebrowsModel',
  'FaceShapeModel1000d',
  'FeaturesFaceModel5',
  'GenderModel2',
  'HairColorModel8',
  'HairStyleModel4',
  'HeadwearModel3',
  'JawModel5',
] as const;

export type ModelName = (typeof MODEL_NAMES)[number];
export type CropMode = 'shoulders' | 'face' | 'eyes';

export const CROP_MODES: Readonly<Record<ModelName, CropMode>> = {
  AgeModel5: 'shoulders',
  AncestryModel9: 'face',
  CharacterFlawsModel3: 'shoulders',
  CharacterModel4: 'shoulders',
  EmotionsModel1600: 'face',
  EyeColorModel3: 'eyes',
  EyebrowsModel: 'shoulders',
  FaceShapeModel1000d: 'face',
  FeaturesFaceModel5: 'shoulders',
  GenderModel2: 'shoulders',
  HairColorModel8: 'shoulders',
  HairStyleModel4: 'shoulders',
  HeadwearModel3: 'shoulders',
  JawModel5: 'shoulders',
};

export const PREMIUM_MODELS: readonly ModelName[] = ['AncestryModel9', 'CharacterFlawsModel3'];

/** The `<model-slug>` part of fixture IDs (data-model.md Fixture.id). */
export const MODEL_SLUGS: Readonly<Record<ModelName, string>> = {
  AgeModel5: 'age',
  AncestryModel9: 'ancestry',
  CharacterFlawsModel3: 'character-flaws',
  CharacterModel4: 'character',
  EmotionsModel1600: 'emotions',
  EyeColorModel3: 'eye-color',
  EyebrowsModel: 'eyebrows',
  FaceShapeModel1000d: 'face-shape',
  FeaturesFaceModel5: 'features-face',
  GenderModel2: 'gender',
  HairColorModel8: 'hair-color',
  HairStyleModel4: 'hair-style',
  HeadwearModel3: 'headwear',
  JawModel5: 'jaw',
};

export function isModelName(value: unknown): value is ModelName {
  return typeof value === 'string' && (MODEL_NAMES as readonly string[]).includes(value);
}

export function isPremium(name: ModelName): boolean {
  return PREMIUM_MODELS.includes(name);
}
