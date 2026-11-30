import { describe, expect, it } from '@jest/globals';

import { MODEL_NAMES } from '../models/model-names.ts';
import {
  censusProblem,
  e2eFixtures,
  e2eSuitable,
  faceCensus,
  isClearMultiFace,
  isNearTie,
  largestFace,
  MIN_PIPELINE_FIXTURES,
  pipelineFixtureCount,
  topLabelMargin,
} from './census.ts';
import type { FixtureManifest } from './schemas.ts';
import { fixture, manifest, output, reference } from './test-data.ts';

const rect = (w: number, h: number, left = 0) => ({ left, top: 0, right: left + w, bottom: h });

describe('faceCensus', () => {
  it('counts every face and keeps the largest two integer areas, descending', () => {
    expect(faceCensus([rect(10, 10), rect(40, 50), rect(20, 30)])).toEqual({ faceCount: 3, faceAreas: [2000, 600] });
    expect(faceCensus([rect(30, 30)])).toEqual({ faceCount: 1, faceAreas: [900] });
    expect(faceCensus([])).toEqual({ faceCount: 0, faceAreas: [] });
  });

  it('largestFace picks the largest, the first of equals, or null', () => {
    expect(largestFace([rect(10, 10), rect(20, 20, 5), rect(20, 20, 9)])).toEqual(rect(20, 20, 5));
    expect(largestFace([])).toBeNull();
  });
});

describe('near-tie and clear multi-face (A-11)', () => {
  it.each([
    [[1000, 970], true],
    [[1000, 950], true],
    [[1000, 949], false],
    [[1000, 800], false],
    [[1000], false],
    [[], false],
  ])('isNearTie(%j) is %s', (areas, expected) => {
    expect(isNearTie(areas)).toBe(expected);
  });

  it.each([
    [[1200, 1000], true],
    [[1199, 1000], false],
    [[1000], false],
  ])('isClearMultiFace(%j) is %s', (areas, expected) => {
    expect(isClearMultiFace(areas)).toBe(expected);
  });
});

describe('censusProblem', () => {
  it('accepts a consistent census', () => {
    expect(censusProblem({ faceFound: true, faceCount: 3, faceAreas: [9, 4] })).toBeUndefined();
    expect(censusProblem({ faceFound: false, faceCount: 0, faceAreas: [] })).toBeUndefined();
  });

  it.each([
    [{ faceFound: true }, 'no face census'],
    [{ faceFound: true, faceCount: 1 }, 'no face census'],
    [{ faceFound: true, faceCount: 0, faceAreas: [] }, 'faceFound true but faceCount 0'],
    [{ faceFound: true, faceCount: 2, faceAreas: [5] }, 'faceAreas has 1 areas for faceCount 2'],
  ])('rejects %j', (value, problem) => {
    expect(censusProblem(value)).toBe(problem);
  });
});

describe('MIN_PIPELINE_FIXTURES (A-12)', () => {
  // Pinned: raising a value is fine, lowering one fails here.
  const PINNED = {
    AgeModel5: 3,
    AncestryModel9: 2,
    CharacterFlawsModel3: 1,
    CharacterModel4: 2,
    EmotionsModel1600: 3,
    EyeColorModel3: 3,
    EyebrowsModel: 3,
    FaceShapeModel1000d: 3,
    FeaturesFaceModel5: 3,
    GenderModel2: 3,
    HairColorModel8: 3,
    HairStyleModel4: 3,
    HeadwearModel3: 3,
    JawModel5: 3,
  } as const;

  it.each(MODEL_NAMES)('%s is at least its pinned minimum', (name) => {
    expect(MIN_PIPELINE_FIXTURES[name]).toBeGreaterThanOrEqual(PINNED[name]);
  });

  it('counts only non-excluded pipeline fixtures that list the model', () => {
    const m: FixtureManifest = {
      ...manifest(1),
      fixtures: [
        fixture('GenderModel2', 1),
        fixture('GenderModel2', 1, 'pipeline'),
        { ...fixture('GenderModel2', 2, 'pipeline'), pipelineExcluded: { reason: 'near-tie' } },
        { ...fixture('JawModel5', 1, 'pipeline'), models: ['JawModel5', 'GenderModel2'] },
      ],
    };
    expect(pipelineFixtureCount(m, 'GenderModel2')).toBe(2);
  });
});

describe('top-label margins (A-17)', () => {
  it('is the top score minus the runner-up, 0 when tied', () => {
    expect(topLabelMargin({ scores: { A: 0.7, B: 0.2, C: 0.1 } })).toBeCloseTo(0.5);
    expect(topLabelMargin({ scores: { A: 0.4, B: 0.4, C: 0.2 } })).toBe(0);
    expect(topLabelMargin({ scores: {} })).toBe(0);
  });

  const f1 = fixture('GenderModel2', 1, 'pipeline');
  const f2 = fixture('GenderModel2', 2, 'pipeline');
  const wide = reference('GenderModel2', [output(f1.id, { A: 0.8, B: 0.1, C: 0.1 }), output(f2.id, { A: 0.4, B: 0.39, C: 0.21 })], 'pipeline');
  const narrowOnIos = reference('GenderModel2', [output(f1.id, { A: 0.5, B: 0.49, C: 0.01 }), output(f2.id, { A: 0.6, B: 0.2, C: 0.2 })], 'pipeline');

  it('e2eSuitable needs a margin above 0.02 in every set that has the fixture', () => {
    expect(e2eSuitable(f1, [[wide]])).toBe(true);
    expect(e2eSuitable(f2, [[wide]])).toBe(false);
    expect(e2eSuitable(f1, [[wide], [narrowOnIos]])).toBe(false);
    expect(e2eSuitable({ ...f1, pipelineExcluded: { reason: 'x' } }, [[wide]])).toBe(false);
    expect(e2eSuitable(fixture('GenderModel2', 1), [[wide]])).toBe(false);
  });

  it('e2eFixtures lists the suitable fixtures of a model', () => {
    const m: FixtureManifest = { ...manifest(1), fixtures: [f1, f2] };
    expect(e2eFixtures(m, [[wide]], 'GenderModel2')).toEqual([f1.id]);
    expect(e2eFixtures(m, [[wide]], 'JawModel5')).toEqual([]);
  });
});
