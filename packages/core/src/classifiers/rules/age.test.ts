import { describe, expect, it } from '@jest/globals';

import { EN } from '../../i18n/en.ts';
import { MODEL_LABELS } from '../../models/labels.ts';
import { AGE } from '../age.ts';
import { ageLines } from './age.ts';
import type { DisplayContext } from './common.ts';
import { ctx, nextDown, nextUp, vec } from './test-context.ts';

const en = ctx();
const age = (given: Record<string, number>, c: DisplayContext = en) => ageLines(vec('AgeModel5', given), c);

describe('ageLines (A.2, FR-013)', () => {
  it('gives a single age when one label covers more than 33%', () => {
    expect(age({ '8': 0.9, '12': 0.1 })).toEqual(['Apparent age: 8']);
  });

  it('gives the range of the labels that together pass 33%', () => {
    expect(age({ '8': 0.2, '5': 0.1, '12': 0.05, '40': 0.01 })).toEqual(['Apparent age: 8 years (5 to 12)']);
  });

  it('treats Infant as 0 in the headline and the range', () => {
    expect(age({ Infant: 0.5 })).toEqual(['Apparent age: 0']);
    expect(age({ Infant: 0.3, '3': 0.2 })).toEqual(['Apparent age: 0 years (0 to 3)']);
  });

  it('does not stop at exactly 0.33f (strictly greater than the Float literal)', () => {
    expect(age({ '20': Math.fround(0.33), '30': 0.01 })).toEqual(['Apparent age: 20 years (20 to 30)']);
  });

  it('stops at the float32 just above 0.33f, and not just below', () => {
    expect(age({ '20': nextUp(0.33), '30': 0.01 })).toEqual(['Apparent age: 20']);
    expect(age({ '20': nextDown(0.33), '30': 0.01 })).toEqual(['Apparent age: 20 years (20 to 30)']);
  });

  it('breaks ties in model label order (stable sort)', () => {
    // "10" comes before "9" in the model's label order.
    expect(age({ '9': 0.4, '10': 0.4 })).toEqual(['Apparent age: 10']);
  });

  it('says "1 years" like native and gives N when min equals max', () => {
    expect(age({ '1': 0.2, '2': 0.2 })).toEqual(['Apparent age: 1 years (1 to 2)']);
    expect(age({ '50': 0.34 })).toEqual(['Apparent age: 50']);
  });

  it('uses the result.apparent_age, result.years and result.to keys', () => {
    const fake: DisplayContext = { ...en, messages: (key) => `<${key}>` };
    expect(age({ '8': 0.2, '5': 0.2 }, fake)).toEqual(['<result.apparent_age> 5 <result.years> (5 <result.to> 8)']);
  });

  it('uses the imported Spanish strings in es', () => {
    expect(age({ '8': 0.2, '5': 0.1, '12': 0.05 }, ctx('es'))).toEqual(['Edad aparente: 8 años (5 a 12)']);
  });

  it('gives Unknown for no scores (FR-023)', () => {
    expect(ageLines([], en)).toEqual(['Unknown']);
  });
});

describe('AGE.display', () => {
  it('gives the same lines from a Map of averaged scores, in model label order', () => {
    const s = Object.fromEntries(vec('AgeModel5', { '8': 0.2, '5': 0.1, '12': 0.05 }).map((e) => [e.label, e.score]));
    expect(AGE.display(new Map([['AgeModel5', s]]), en)).toEqual(['Apparent age: 8 years (5 to 12)']);
    expect(EN('result.apparent_age')).toBe('Apparent age:');
  });

  it('has the 101 AgeModel5 labels in model order', () => {
    expect(MODEL_LABELS.AgeModel5).toHaveLength(101);
    expect(MODEL_LABELS.AgeModel5.slice(0, 3)).toEqual(['1', '10', '100']);
    expect(MODEL_LABELS.AgeModel5.at(-1)).toBe('Infant');
  });
});
