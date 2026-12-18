import { describe, expect, it } from '@jest/globals';

import type { PhysicalFeatureVectors } from './physical-features.ts';
import { physicalFeaturesLines } from './physical-features.ts';
import { ctx, float32AtOrAbove, float32Below, vec } from './test-context.ts';

const NONE: PhysicalFeatureVectors = {
  headwear: vec('HeadwearModel3', { Clear: 1 }),
  eyebrows: vec('EyebrowsModel', { 'Medium Eyebrows': 1 }),
  jaw: vec('JawModel5', { Clear: 1 }),
  face: vec('FeaturesFaceModel5', { Clear: 1 }),
};
const pf = (v: Partial<PhysicalFeatureVectors>, c = ctx()) => physicalFeaturesLines({ ...NONE, ...v }, c);

describe('physicalFeaturesLines (A.9, FR-020)', () => {
  it('says "No physical features detected" when nothing is kept', () => {
    expect(pf({})).toEqual(['No physical features detected']);
    expect(physicalFeaturesLines({ headwear: [], eyebrows: [], jaw: [], face: [] }, ctx('es'))).toEqual(['No se detectaron características físicas']);
  });

  it.each([
    ['headwear', 'HeadwearModel3', 'Hat', 0.2],
    ['eyebrows', 'EyebrowsModel', 'Thick Eyebrows', 0.35],
    ['jaw', 'JawModel5', 'Beard', 0.08],
    ['face', 'FeaturesFaceModel5', 'Glasses', 0.25],
  ] as const)('keeps %s labels at the model threshold (Double literal), both ways', (key, model, label, bound) => {
    const at = float32AtOrAbove(bound);
    expect(pf({ [key]: vec(model, { [label]: at }) })).toEqual([`${label} (${Math.round(at * 100)}%)`]);
    expect(pf({ [key]: vec(model, { [label]: float32Below(bound) }) })).toEqual(['No physical features detected']);
  });

  it('always drops Clear, and keeps only the higher of Thick and Thin Eyebrows', () => {
    expect(pf({ headwear: vec('HeadwearModel3', { Clear: 0.9, Hat: 0.1 }) })).toEqual(['No physical features detected']);
    expect(pf({ eyebrows: vec('EyebrowsModel', { 'Thin Eyebrows': 0.4, 'Thick Eyebrows': 0.45, 'Medium Eyebrows': 0.9 }) })).toEqual(['Thick Eyebrows (45%)']);
    expect(pf({ eyebrows: vec('EyebrowsModel', { 'No Eyebrows': 0.9 }) })).toEqual(['No physical features detected']);
  });

  it('sorts all kept items by unrescaled score, ties keeping Headwear, Eyebrows, Jaw, Face order', () => {
    expect(
      pf({
        headwear: vec('HeadwearModel3', { 'Baseball Cap': 0.3 }),
        eyebrows: vec('EyebrowsModel', { 'Thin Eyebrows': 0.5 }),
        jaw: vec('JawModel5', { Beard: 0.3, Stubble: 0.1 }),
        face: vec('FeaturesFaceModel5', { Sunglasses: 0.88 }),
      }),
    ).toEqual(['Sunglasses (88%)', 'Thin Eyebrows (50%)', 'Baseball Cap (30%)', 'Beard (30%)', 'Stubble (10%)']);
  });
});
