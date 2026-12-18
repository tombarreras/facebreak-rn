import { describe, expect, it } from '@jest/globals';

import { CATALOGUE } from '../classifiers/catalogue.ts';
import { PAIR_GROUPS, PRIMARY_NAMES } from '../classifiers/rules/hair-color-tables.ts';
import { COMPOUNDS } from '../classifiers/rules/hair-style-compounds.ts';
import { MODEL_LABELS } from '../models/labels.ts';
import type { ModelName } from '../models/model-names.ts';
import { displayGoldenCases } from './display-cases.ts';
import { compareCases, formatFloat32, parseDisplayCases } from './display-schema.ts';
import type { ReferenceFile } from './schemas.ts';

function reference(model: ModelName, level: 'model' | 'pipeline', rows: [string, Record<string, number> | null][]): ReferenceFile {
  return {
    version: 1,
    model,
    level,
    modelSha256: 'a'.repeat(64),
    recordedAt: '2026-12-09T00:00:00Z',
    recorder: 'r',
    runtimeVersion: '2',
    device: 'd',
    outputs: rows.map(([fixtureId, scores]) => ({ fixtureId, inputSha256: scores ? 'b'.repeat(64) : null, faceFound: scores !== null, topLabels: [], scores: scores ?? {} })),
  };
}

const inputs = {
  model: [reference('HairColorModel8', 'model', [['hair-color/model-01', { Black: 0.621094, Brown: 0.378906 }]]), reference('JawModel5', 'model', [['jaw/model-01', { Beard: 0.9, Clear: 0.1 }]])],
  pipeline: [
    reference('EmotionsModel1600', 'pipeline', [
      ['emotions/pipeline-01', { Happy: 0.2, Sad: 0.5, Silly: 0.3 }],
      ['emotions/pipeline-02', null],
    ]),
  ],
};
const cases = displayGoldenCases(inputs);

describe('displayGoldenCases (research §6)', () => {
  it('is deterministic, sorted and valid', () => {
    expect(displayGoldenCases(inputs)).toEqual(cases);
    expect([...cases].sort(compareCases)).toEqual(cases);
    const file = { version: 1, generatedFrom: { modelsLockSha256: 'c'.repeat(64), references: 'golden/references/{model,pipeline}' }, cases: JSON.parse(JSON.stringify(cases)) as unknown };
    expect(parseDisplayCases(file).cases).toHaveLength(cases.length);
  });

  it('IDs are <classifierId>/<source>/<name>, unique per locale and form', () => {
    const keys = new Set(cases.map((c) => `${c.id} ${c.locale} ${c.form}`));
    expect(keys.size).toBe(cases.length);
    for (const c of cases) expect(c.id).toMatch(new RegExp(`^${c.classifier}/${c.source}/[a-z0-9_-]+$`));
  });

  it('makes one model case per model-level row and one pipeline case per row with a face, with identical float32 scores', () => {
    const hair = cases.find((c) => c.id === 'hair-color/model/hair-color-model-01' && c.locale === 'en-US');
    expect(hair?.fixtureId).toBe('hair-color/model-01');
    expect(hair?.vectors.HairColorModel8?.find(([l]) => l === 'Black')?.[1]).toBe(formatFloat32(0.621094));
    expect(cases.some((c) => c.id === 'emotions/pipeline/emotions-pipeline-01')).toBe(true);
    expect(cases.some((c) => c.id === 'emotions/pipeline/emotions-pipeline-02')).toBe(false);
  });

  it('gives the other feature models neutral vectors (research A-12)', () => {
    const jaw = cases.find((c) => c.id === 'physical-features/model/jaw-model-01');
    expect(jaw?.vectors.JawModel5?.find(([l]) => l === 'Beard')?.[1]).toBe(0.9);
    expect(jaw?.vectors.HeadwearModel3?.find(([l]) => l === 'Clear')?.[1]).toBe(1);
    expect(jaw?.vectors.EyebrowsModel?.find(([l]) => l === 'Medium Eyebrows')?.[1]).toBe(1);
    expect(jaw?.vectors.FeaturesFaceModel5?.find(([l]) => l === 'Clear')?.[1]).toBe(1);
  });

  it('keeps only the top two Emotions labels, highest first', () => {
    const emotions = cases.find((c) => c.id === 'emotions/pipeline/emotions-pipeline-01');
    expect(emotions?.vectors.EmotionsModel1600).toEqual([
      ['Sad', 0.5],
      ['Silly', 0.3],
    ]);
  });

  it('has every case in en-US, and in es with both forms for gendered classifiers only', () => {
    const ids = new Set(cases.map((c) => c.id));
    for (const id of ids) {
      const own = cases.filter((c) => c.id === id);
      const gendered = CATALOGUE.find((c) => c.id === own[0]?.classifier)?.gendered;
      expect(own.map((c) => `${c.locale}/${c.form}`)).toEqual(gendered ? ['en-US/masculine', 'es/feminine', 'es/masculine'] : ['en-US/masculine', 'es/masculine']);
    }
  });

  it('takes the locales as a parameter (research A-6)', () => {
    const enOnly = displayGoldenCases({ ...inputs, locales: ['en-US'] });
    expect(new Set(enOnly.map((c) => c.locale))).toEqual(new Set(['en-US']));
  });

  it('reaches every A.7.1, A.7.2 and A.8.1 entry, every Solo colour and every label alone', () => {
    const ids = new Set(cases.map((c) => c.id));
    const slug = (s: string) => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-');
    for (const [primary, partners] of PRIMARY_NAMES) for (const [secondary] of partners) expect(ids.has(`hair-color/synthetic/a71-${slug(primary)}-${slug(secondary)}`)).toBe(true);
    for (const group of PAIR_GROUPS) for (const p of group.partners) for (const colour of p.colours) expect(ids.has(`hair-color/synthetic/a72-${slug(group.colour)}-${slug(colour)}`)).toBe(true);
    const styleLabel = (s: string) => (s === 'Hairless' ? 'Bald' : s);
    for (const [first, seconds] of COMPOUNDS) for (const [second] of seconds) expect(ids.has(`hair-style/synthetic/a81-${slug(styleLabel(first))}-${slug(styleLabel(second))}`)).toBe(true);
    for (const colour of MODEL_LABELS.HairColorModel8.filter((l) => l !== 'Bald')) expect(ids.has(`hair-color/synthetic/solo-${slug(colour)}`)).toBe(true);
    for (const label of MODEL_LABELS.CharacterModel4) expect(ids.has(`character/synthetic/only-${slug(label)}`)).toBe(true);
  });

  it('has all-zero vectors, ties and the float32 at, below and above each threshold', () => {
    const ids = new Set(cases.map((c) => c.id));
    for (const c of CATALOGUE) expect(ids.has(`${c.id}/synthetic/all-zero`)).toBe(true);
    expect(ids.has('gender/synthetic/female-0_5')).toBe(true);
    const at = cases.find((c) => c.id === 'ancestry/synthetic/keep-0_0625-at')?.vectors.AncestryModel9?.[0]?.[1];
    const below = cases.find((c) => c.id === 'ancestry/synthetic/keep-0_0625-below')?.vectors.AncestryModel9?.[0]?.[1] ?? 0;
    const above = cases.find((c) => c.id === 'ancestry/synthetic/keep-0_0625-above')?.vectors.AncestryModel9?.[0]?.[1] ?? 0;
    expect(at).toBe(0.0625);
    expect(Math.fround(below)).toBeLessThan(0.0625);
    expect(Math.fround(above)).toBeGreaterThan(0.0625);
    for (const name of ['closed-0_5-at', 'stop-0_85-below']) expect(ids.has(`eye-color/synthetic/${name}`)).toBe(true);
    for (const name of ['group-0_4-at', 'group-0_07-below', 'promote-0_41-0_385']) expect(ids.has(`face-shape/synthetic/${name}`)).toBe(true);
    for (const name of ['headwear-0_2-at', 'eyebrows-0_35-above', 'jaw-0_08-below', 'face-0_25-at']) expect(ids.has(`physical-features/synthetic/${name}`)).toBe(true);
  });
});
