import { describe, expect, it } from '@jest/globals';

import { MODEL_NAMES, CROP_MODES, PREMIUM_MODELS } from '../models/model-names.ts';
import type { ModelName } from '../models/model-names.ts';
import { CATALOGUE, GENDER_FORM_MODEL, modelsToLoad } from './catalogue.ts';
import { DEFAULT_CLASSIFIER_ID, findClassifier } from './definition.ts';
import type { Scores } from './definition.ts';
import { ctx } from './rules/test-context.ts';

// FR-004 and data-model.md § The catalogue.
const EXPECTED: [string, ModelName[], string][] = [
  ['ancestry', ['AncestryModel9'], 'face'],
  ['age', ['AgeModel5'], 'shoulders'],
  ['character', ['CharacterModel4'], 'shoulders'],
  ['character-flaws', ['CharacterFlawsModel3'], 'shoulders'],
  ['emotions', ['EmotionsModel1600'], 'face'],
  ['eye-color', ['EyeColorModel3'], 'eyes'],
  ['face-shape', ['FaceShapeModel1000d'], 'face'],
  ['gender', ['GenderModel2'], 'shoulders'],
  ['hair-color', ['HairColorModel8'], 'shoulders'],
  ['hair-style', ['HairStyleModel4'], 'shoulders'],
  ['physical-features', ['HeadwearModel3', 'EyebrowsModel', 'JawModel5', 'FeaturesFaceModel5'], 'shoulders'],
];

describe('CATALOGUE (data-model.md § The catalogue)', () => {
  it('has the 11 classifiers in FR-002 order', () => {
    expect(CATALOGUE.map((c) => c.id)).toEqual(EXPECTED.map((e) => e[0]));
  });

  it('names each classifier.<id>', () => {
    for (const c of CATALOGUE) expect(c.nameKey).toBe(`classifier.${c.id}`);
  });

  it('marks exactly Ancestry and Character Flaws premium; the default Age is present and free', () => {
    expect(CATALOGUE.filter((c) => c.tier === 'premium').map((c) => c.id)).toEqual(['ancestry', 'character-flaws']);
    expect(findClassifier(CATALOGUE, DEFAULT_CLASSIFIER_ID)?.tier).toBe('free');
  });

  it("uses exactly FR-004's models, every crop equal to the primary crop and to 001's CROP_MODES (FR-006)", () => {
    for (const [id, models, crop] of EXPECTED) {
      const c = findClassifier(CATALOGUE, id);
      expect(c?.models.map((m) => m.model)).toEqual(models);
      expect(c?.primaryCropMode).toBe(crop);
      for (const m of c?.models ?? []) {
        expect(m.cropMode).toBe(crop);
        expect(CROP_MODES[m.model]).toBe(crop);
      }
    }
  });

  it('limits Emotions to its top 2 labels and no other classifier', () => {
    expect(CATALOGUE.filter((c) => c.topLabels !== undefined).map((c) => [c.id, c.topLabels])).toEqual([['emotions', 2]]);
  });

  it('marks exactly Character, Character Flaws, Emotions and Gender gendered (FR-026)', () => {
    expect(CATALOGUE.filter((c) => c.gendered).map((c) => c.id)).toEqual(['character', 'character-flaws', 'emotions', 'gender']);
  });

  it('uses every model exactly once, and the premium models are the premium classifiers', () => {
    const used = CATALOGUE.flatMap((c) => c.models.map((m) => m.model));
    expect([...used].sort()).toEqual([...MODEL_NAMES].sort());
    expect(CATALOGUE.filter((c) => c.tier === 'premium').flatMap((c) => c.models.map((m) => m.model)).sort()).toEqual([...PREMIUM_MODELS].sort());
  });

  it('feeds each rule with its vectors; Physical Features gets the four by model', () => {
    const pf = findClassifier(CATALOGUE, 'physical-features');
    const averaged = new Map<ModelName, Scores>([
      ['HeadwearModel3', { Hat: 0.6, Clear: 0.4 }],
      ['EyebrowsModel', { 'Thin Eyebrows': 0.5, 'Medium Eyebrows': 0.5 }],
      ['JawModel5', { Beard: 0.3, Clear: 0.7 }],
      ['FeaturesFaceModel5', { Glasses: 0.9, Clear: 0.1 }],
    ]);
    expect(pf?.display(averaged, ctx())).toEqual(['Glasses (90%)', 'Hat (60%)', 'Thin Eyebrows (50%)', 'Beard (30%)']);
    expect(findClassifier(CATALOGUE, 'gender')?.display(new Map([['GenderModel2', { Female: 0.25, Male: 0.75 }]]), ctx())).toEqual(['Male (75%)', 'Female (25%)']);
    expect(findClassifier(CATALOGUE, 'hair-style')?.display(new Map([['HairStyleModel4', { Bald: 1 }]]), ctx())).toEqual(['Bald (100%)']);
  });
});

describe('modelsToLoad', () => {
  it("is the classifier's own models outside gendered locales", () => {
    for (const c of CATALOGUE) expect(modelsToLoad(c, false)).toEqual(c.models.map((m) => m.model));
  });

  it('adds GenderModel2 for gendered classifiers other than Gender in gendered locales, without duplicates', () => {
    for (const c of CATALOGUE) {
      const models = modelsToLoad(c, true);
      const expected = c.gendered && c.id !== 'gender' ? [...c.models.map((m) => m.model), GENDER_FORM_MODEL] : c.models.map((m) => m.model);
      expect(models).toEqual(expected);
      expect(new Set(models).size).toBe(models.length);
    }
  });
});
