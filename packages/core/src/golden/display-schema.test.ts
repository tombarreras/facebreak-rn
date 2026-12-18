import { describe, expect, it } from '@jest/globals';

import { MODEL_LABELS } from '../models/labels.ts';
import type { DisplayCasesFile, DisplayGoldenCase } from './display-schema.ts';
import { formatFloat32, isStoredFloat32, parseDisplayCases, parseDisplayOutputs, serializeDisplayCases, serializeDisplayOutputs } from './display-schema.ts';

const hair = (blond: number) => MODEL_LABELS.HairColorModel8.map((l) => [l, l === 'Blond' ? blond : l === 'Red' ? 0.33 : 0] as [string, number]);
const base: DisplayGoldenCase = { id: 'hair-color/synthetic/a71-blond-red', classifier: 'hair-color', source: 'synthetic', locale: 'en-US', form: 'masculine', vectors: { HairColorModel8: hair(0.55) } };
const file = (cases: unknown[]): unknown => ({ version: 1, generatedFrom: { modelsLockSha256: 'a'.repeat(64), references: 'golden/references/{model,pipeline}' }, cases });
const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};

describe('formatFloat32 (research §6)', () => {
  it('prints the shortest decimal that maps back to the same float32', () => {
    expect(formatFloat32(Math.fround(0.1))).toBe(0.1);
    expect(formatFloat32(Math.fround(0.0625))).toBe(0.0625);
    expect(formatFloat32(0)).toBe(0);
    expect(formatFloat32(Math.fround(0.941406))).toBe(0.941406);
    for (const x of [1e-7, 0.33333334, 0.062499996, 0.85, 123.456]) expect(Math.fround(formatFloat32(x))).toBe(Math.fround(x));
  });

  it('isStoredFloat32 rejects non-float32 values and longer decimals', () => {
    expect(isStoredFloat32(0.1)).toBe(true);
    expect(isStoredFloat32(Math.fround(0.1))).toBe(false);
    expect(isStoredFloat32(0.1000000001)).toBe(false);
    expect(isStoredFloat32(Number.NaN)).toBe(false);
  });
});

describe('parseDisplayCases (contracts/display-goldens.md)', () => {
  it('accepts the contract example', () => {
    expect(parseDisplayCases(file([base])).cases).toHaveLength(1);
  });

  it.each([
    ['an unknown key', [{ ...base, extra: 1 }], 'unknown key'],
    ['an unsorted list', [{ ...base, id: 'hair-color/synthetic/b' }, { ...base, id: 'hair-color/synthetic/a' }], 'sorted'],
    ['a duplicate (id, locale, form)', [base, base], 'repeats'],
    ['a locale other than en-US or es', [{ ...base, locale: 'en' }], 'locale'],
    ['feminine in en-US', [{ ...base, classifier: 'gender', id: 'gender/synthetic/x', form: 'feminine', vectors: { GenderModel2: [['Female', 0.5], ['Male', 0.5]] } }], 'feminine'],
    ['feminine on a non-gendered classifier', [{ ...base, locale: 'es', form: 'feminine' }], 'feminine'],
    ['a score that is not a float32', [{ ...base, vectors: { HairColorModel8: hair(0.5500000001) } }], 'float32'],
    ['a score that is not the shortest decimal', [{ ...base, vectors: { HairColorModel8: hair(Math.fround(0.55)) } }], 'float32'],
    ['labels out of model order', [{ ...base, vectors: { HairColorModel8: [...hair(0.55)].reverse() } }], 'label order'],
    ['a missing model', [{ ...base, vectors: {} }], 'exactly HairColorModel8'],
    ['an ID of the wrong shape', [{ ...base, id: 'hair-color/a71' }], '<classifierId>/<source>/<name>'],
    ['a model case without its fixture', [{ ...base, id: 'hair-color/model/x', source: 'model' }], 'fixtureId'],
  ])('rejects %s', (_name, cases, message) => {
    expect(errorOf(() => parseDisplayCases(file(cases)))).toContain(message);
  });

  it('rejects a wrong version', () => {
    expect(errorOf(() => parseDisplayCases({ ...(file([base]) as object), version: 2 }))).toContain('version');
  });

  it('requires Emotions vectors to be the top two labels, highest first', () => {
    const emotions = (vector: unknown) => ({ ...base, id: 'emotions/synthetic/x', classifier: 'emotions', vectors: { EmotionsModel1600: vector } });
    expect(parseDisplayCases(file([emotions([['Happy', 0.5], ['Silly', 0.3]])])).cases).toHaveLength(1);
    expect(errorOf(() => parseDisplayCases(file([emotions([['Silly', 0.3], ['Happy', 0.5]])])))).toContain('top two');
    expect(errorOf(() => parseDisplayCases(file([emotions([['Happy', 0.5]])])))).toContain('top two');
  });
});

describe('parseDisplayOutputs', () => {
  const outputs = (o: unknown[]) => ({
    version: 1,
    classifier: 'hair-color',
    recordedAt: '2026-12-18T00:00:00Z',
    recorder: 'tools/golden-recorder/DisplayGoldenRecorderTest.kt',
    native: { repo: 'tombarreras/facebreak', commit: 'b'.repeat(40) },
    jdk: '17.0.21',
    outputs: o,
  });
  const line = { id: base.id, locale: 'en-US', form: 'masculine', nativeLines: ['Strawberry Blond (62% Blond / 38% Red)'] };

  it('accepts one output per case in the same order', () => {
    expect(parseDisplayOutputs(outputs([line]), [base]).outputs).toHaveLength(1);
  });

  it('rejects a missing or reordered output and non-string lines', () => {
    expect(errorOf(() => parseDisplayOutputs(outputs([]), [base]))).toContain('cases.json has 1');
    expect(errorOf(() => parseDisplayOutputs(outputs([{ ...line, locale: 'es' }]), [base]))).toContain('but the case is');
    expect(errorOf(() => parseDisplayOutputs(outputs([{ ...line, nativeLines: [1] }]), [base]))).toContain('nativeLines');
  });
});

describe('canonical serialization', () => {
  it('is 2-space JSON with one-line pairs, fixed key order and a trailing newline, and parses back', () => {
    const f: DisplayCasesFile = { version: 1, generatedFrom: { modelsLockSha256: 'a'.repeat(64), references: 'golden/references/{model,pipeline}' }, cases: [{ ...base, vectors: { HairColorModel8: hair(Math.fround(0.55)) } }] };
    const text = serializeDisplayCases(f);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('          ["Blond", 0.55],');
    expect(text.indexOf('"id"')).toBeLessThan(text.indexOf('"classifier"'));
    expect(serializeDisplayCases(parseDisplayCases(JSON.parse(text)))).toBe(text);
    const outputsText = serializeDisplayOutputs({ version: 1, classifier: 'hair-color', recordedAt: 'x', recorder: 'r', native: { repo: 'a', commit: 'c' }, jdk: 'j', outputs: [] });
    expect(outputsText.endsWith('\n')).toBe(true);
  });
});
