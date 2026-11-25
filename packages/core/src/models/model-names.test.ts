import { describe, expect, it } from '@jest/globals';

import { CROP_MODES, isModelName, isPremium, MODEL_NAMES, MODEL_SLUGS } from './model-names.ts';

describe('MODEL_NAMES', () => {
  it('lists the 14 shipped models, sorted', () => {
    expect(MODEL_NAMES).toHaveLength(14);
    expect([...MODEL_NAMES]).toEqual([...MODEL_NAMES].sort());
    expect(new Set(MODEL_NAMES).size).toBe(14);
    // The native TfliteModels.ALL list.
    expect([...MODEL_NAMES].sort()).toEqual(
      [
        'AgeModel5',
        'AncestryModel9',
        'CharacterModel4',
        'CharacterFlawsModel3',
        'EmotionsModel1600',
        'EyebrowsModel',
        'EyeColorModel3',
        'FeaturesFaceModel5',
        'FaceShapeModel1000d',
        'GenderModel2',
        'HairColorModel8',
        'HairStyleModel4',
        'HeadwearModel3',
        'JawModel5',
      ].sort(),
    );
  });

  it('gives every model the crop mode from research A-10', () => {
    const eyes = ['EyeColorModel3'];
    const face = ['EmotionsModel1600', 'FaceShapeModel1000d', 'AncestryModel9'];
    for (const name of MODEL_NAMES) {
      const expected = eyes.includes(name) ? 'eyes' : face.includes(name) ? 'face' : 'shoulders';
      expect([name, CROP_MODES[name]]).toEqual([name, expected]);
    }
  });

  it('marks only AncestryModel9 and CharacterFlawsModel3 as premium', () => {
    expect(MODEL_NAMES.filter(isPremium)).toEqual(['AncestryModel9', 'CharacterFlawsModel3']);
  });

  it('has a unique fixture slug per model', () => {
    const slugs = MODEL_NAMES.map((n) => MODEL_SLUGS[n]);
    expect(new Set(slugs).size).toBe(14);
    expect(slugs.every((s) => /^[a-z0-9-]+$/.test(s))).toBe(true);
    expect(MODEL_SLUGS.CharacterFlawsModel3).toBe('character-flaws');
  });

  it('recognises model names', () => {
    expect(isModelName('JawModel5')).toBe(true);
    expect(isModelName('JawModel4')).toBe(false);
  });
});
