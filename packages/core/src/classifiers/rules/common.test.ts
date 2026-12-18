import { describe, expect, it } from '@jest/globals';

import { MODEL_LABELS } from '../../models/labels.ts';
import { displayName, fallbackLine, floatSum, geDouble, gtDouble, gtFloat, rescale, sortDescending, toScoreVector } from './common.ts';
import { ctx, nextUp } from './test-context.ts';

describe('sortDescending (FR-010)', () => {
  it('is stable: ties keep label order, and the input is not mutated', () => {
    const input = [
      { label: 'a', score: 0.1 },
      { label: 'b', score: 0.5 },
      { label: 'c', score: 0.1 },
      { label: 'd', score: 0.5 },
    ];
    const copy = input.map((e) => ({ ...e }));
    expect(sortDescending(input).map((e) => e.label)).toEqual(['b', 'd', 'a', 'c']);
    expect(input).toEqual(copy);
  });
});

describe('toScoreVector', () => {
  it('builds entries in MODEL_LABELS order, not JS key order, with float32 scores', () => {
    const v = toScoreVector('AgeModel5', { '9': 0.1, '10': 0.2, Infant: 0.3 });
    expect(v.map((e) => e.label)).toEqual(['10', '9', 'Infant']);
    expect(v[0]?.score).toBe(Math.fround(0.2));
    expect(Object.keys({ '9': 1, '10': 1 })).toEqual(['9', '10']);
  });

  it('omits labels missing from the map (Emotions keeps two)', () => {
    expect(toScoreVector('EmotionsModel1600', { Sad: 0.3, Happy: 0.7 })).toEqual([
      { label: 'Happy', score: Math.fround(0.7) },
      { label: 'Sad', score: Math.fround(0.3) },
    ]);
    expect(toScoreVector('EmotionsModel1600', undefined)).toEqual([]);
    expect(MODEL_LABELS.EmotionsModel1600).toHaveLength(10);
  });
});

describe('rescale and floatSum', () => {
  it('divides each score by the float32 sum, rounding to float32 after every operation', () => {
    const v = [
      { label: 'a', score: Math.fround(0.1) },
      { label: 'b', score: Math.fround(0.2) },
    ];
    const sum = Math.fround(Math.fround(0.1) + Math.fround(0.2));
    expect(floatSum(v)).toBe(sum);
    expect(rescale(v)).toEqual({ vector: [{ label: 'a', score: Math.fround(Math.fround(0.1) / sum) }, { label: 'b', score: Math.fround(Math.fround(0.2) / sum) }], zeroSum: false });
  });

  it('reports a zero sum instead of producing NaN', () => {
    expect(rescale([{ label: 'a', score: 0 }])).toEqual({ vector: [], zeroSum: true });
    expect(rescale([])).toEqual({ vector: [], zeroSum: true });
  });
});

describe('comparisons (research §2)', () => {
  it('compares a float32 widened to double against a Double literal', () => {
    expect(geDouble(Math.fround(0.04), 0.04)).toBe(false);
    expect(geDouble(nextUp(0.04), 0.04)).toBe(true);
    expect(gtDouble(Math.fround(0.5), 0.5)).toBe(false);
  });

  it('compares against a Float literal as float32', () => {
    expect(gtFloat(Math.fround(0.33), 0.33)).toBe(false);
    expect(gtFloat(nextUp(0.33), 0.33)).toBe(true);
    // The Double literal would give the opposite answer at 0.33f, which is above 0.33.
    expect(Math.fround(0.33) > 0.33).toBe(true);
  });
});

describe('displayName (A.10, FR-011)', () => {
  const en = ctx();
  it.each([
    ['AncestryModel9', 'Western Europe (France and Germany)', 'Western Europe (France and Germany)'],
    ['CharacterModel4', 'Beautiful', 'Classically Beautiful'],
    ['CharacterModel4', 'Kind', 'Kind'],
    ['CharacterFlawsModel3', 'Cranky', 'Cantankerous'],
    ['CharacterFlawsModel3', 'Timid', 'Anxious'],
    ['CharacterFlawsModel3', 'Vain', 'Vain'],
    ['EmotionsModel1600', 'Happy', 'Happy'],
    ['GenderModel2', 'Female', 'Female'],
    ['GenderModel2', 'Male', 'Male'],
    ['EyeColorModel3', 'Blue Eyes', 'Blue'],
    ['EyeColorModel3', 'Closed Eyes', 'No eyes detected'],
    ['FaceShapeModel1000d', 'Oval', 'Oval'],
    ['HairColorModel8', 'Neon Red', 'Neon Red'],
    ['HairStyleModel4', 'Hairless', 'Bald'],
    ['HairStyleModel4', 'Long', 'Long Hair'],
    ['HairStyleModel4', "Men's Medium", 'Medium-Length Hair'],
    ['HairStyleModel4', "Women's Medium", 'Medium-Length Hair'],
    ['HairStyleModel4', "Women's Short", 'Short Hair'],
    ['HairStyleModel4', 'Pixie', 'Pixie'],
    ['HeadwearModel3', 'Cowboy Hat', 'Cowboy Hat'],
    ['EyebrowsModel', 'Thick Eyebrows', 'Thick Eyebrows'],
    ['FeaturesFaceModel5', 'Sunglasses', 'Sunglasses'],
  ] as const)('%s %s → %s', (model, label, shown) => {
    expect(displayName(model, label, en)).toBe(shown);
  });

  it('shows Unknown for a label with no entry', () => {
    expect(displayName('HairStyleModel4', 'Spiky', en)).toBe('Unknown');
    expect(displayName('AgeModel5', '42', en)).toBe('Unknown');
  });

  it('applies the gender form to gendered labels only', () => {
    expect(displayName('CharacterModel4', 'Honest', ctx('es', 'feminine'))).toBe('Honesta');
    expect(displayName('CharacterModel4', 'Honest', ctx('es', 'masculine'))).toBe('Honesto');
    expect(displayName('HairColorModel8', 'Black', ctx('es', 'feminine'))).toBe(displayName('HairColorModel8', 'Black', ctx('es', 'masculine')));
  });
});

describe('fallbackLine (FR-023)', () => {
  it('gives the nothing-detected lines and Unknown otherwise', () => {
    const en = ctx();
    expect(fallbackLine('eye-color', en)).toBe('No eyes detected');
    expect(fallbackLine('hair-color', en)).toBe('No hair detected');
    expect(fallbackLine('physical-features', en)).toBe('No physical features detected');
    for (const id of ['ancestry', 'age', 'character', 'character-flaws', 'emotions', 'face-shape', 'gender', 'hair-style']) expect(fallbackLine(id, en)).toBe('Unknown');
    expect(fallbackLine('ancestry', ctx('es'))).toBe('Desconocido');
  });
});
