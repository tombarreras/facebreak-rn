import { describe, expect, it } from '@jest/globals';

import { attributionEntries, checkAttributionCoverage, coverageOk, globToRegExp } from './attributions.ts';
import type { AttributionRecord } from './schema.ts';

const CROWN: AttributionRecord = {
  id: 'flaticon-crown',
  title: 'Crown',
  author: 'Freepik',
  source: 'Flaticon',
  sourceUrl: 'https://www.flaticon.com/free-icons/crown',
  licence: 'Flaticon Free License (with attribution)',
  credit: 'Crown icons created by Freepik - Flaticon',
  files: ['assets/images/premium/ic_premium.png', 'assets/images/premium/ic_premium@*.png', 'assets/images/premium/ic_premium_pending*.png'],
};
const FACE_ID: AttributionRecord = { ...CROWN, id: 'flaticon-face-id', title: 'Face id', author: 'inipagistudio', credit: 'Face id icons created by inipagistudio - Flaticon', files: ['assets/images/premium/ic_free*.png'] };
const MODELS: AttributionRecord = { ...CROWN, id: 'facebreak-models', title: 'FaceBreak models', files: ['assets/models/*.tflite'], models: '*' };

const FILES = [
  'assets/attributions.json',
  'assets/images/premium/ic_free.png',
  'assets/images/premium/ic_free@2x.png',
  'assets/images/premium/ic_premium.png',
  'assets/images/premium/ic_premium@3x.png',
  'assets/images/premium/ic_premium_pending.png',
];

describe('attributionEntries', () => {
  it('maps records to asset entries with the credit and link', () => {
    const [entry] = attributionEntries([FACE_ID]);
    expect(entry).toMatchObject({ id: 'asset:flaticon-face-id', source: 'asset', name: 'Face id', version: null, licence: 'Flaticon Free License (with attribution)', url: 'https://www.flaticon.com/free-icons/crown' });
    expect(entry?.text).toContain('Face id icons created by inipagistudio - Flaticon');
    expect(entry?.text).toContain('inipagistudio');
  });
});

describe('checkAttributionCoverage (FR-051, FR-053, A-31)', () => {
  it('passes when every file and model matches exactly one record', () => {
    const coverage = checkAttributionCoverage([CROWN, FACE_ID, MODELS], [...FILES, 'assets/models/AgeModel5.tflite'], ['AgeModel5', 'GenderModel2']);
    expect(coverage).toEqual({ missing: [], ambiguous: [], unused: [] });
    expect(coverageOk(coverage)).toBe(true);
  });

  it('reports a missing file', () => {
    const coverage = checkAttributionCoverage([CROWN, MODELS], FILES, ['AgeModel5']);
    expect(coverage.missing).toEqual(['assets/images/premium/ic_free.png', 'assets/images/premium/ic_free@2x.png']);
    expect(coverageOk(coverage)).toBe(false);
  });

  it('reports an overlapping glob as ambiguous', () => {
    const greedy: AttributionRecord = { ...CROWN, id: 'greedy', files: ['assets/images/**'] };
    const coverage = checkAttributionCoverage([CROWN, FACE_ID, MODELS, greedy], FILES, ['AgeModel5']);
    expect(coverage.ambiguous).toEqual(FILES.slice(1));
  });

  it('reports an unused record', () => {
    const stale: AttributionRecord = { ...CROWN, id: 'stale', files: ['assets/images/gone.png'] };
    expect(checkAttributionCoverage([CROWN, FACE_ID, MODELS, stale], FILES, ['AgeModel5']).unused).toEqual(['stale']);
  });

  it('matches models by name, and reports an unattributed or doubly attributed model', () => {
    const named: AttributionRecord = { ...CROWN, id: 'named', files: [], models: ['AgeModel5'] };
    expect(checkAttributionCoverage([CROWN, FACE_ID, named], FILES, ['AgeModel5', 'EyeColorModel3']).missing).toEqual(['model:EyeColorModel3']);
    expect(checkAttributionCoverage([CROWN, FACE_ID, MODELS, named], FILES, ['AgeModel5']).ambiguous).toEqual(['model:AgeModel5']);
  });

  it('globs: * stays in a folder, ** crosses folders, ? is one character', () => {
    expect(globToRegExp('assets/*.png').test('assets/a.png')).toBe(true);
    expect(globToRegExp('assets/*.png').test('assets/x/a.png')).toBe(false);
    expect(globToRegExp('assets/**/a.png').test('assets/x/y/a.png')).toBe(true);
    expect(globToRegExp('assets/?.png').test('assets/ab.png')).toBe(false);
    expect(globToRegExp('assets/a+b.png').test('assets/a+b.png')).toBe(true);
  });
});
