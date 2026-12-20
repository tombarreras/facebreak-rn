import { describe, expect, it } from '@jest/globals';

import { EN } from '../../i18n/en.ts';
import { formatNumber } from '../../i18n/number.ts';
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

  // 008 FR-005, FR-015: one message per line (result.age.single / result.age.range) with params,
  // replacing the concatenation of result.apparent_age, result.years and result.to.
  it('uses the result.age.range and result.age.single messages with params', () => {
    const fake: DisplayContext = { ...en, messages: (key, params) => `<${key} ${JSON.stringify(params)}>` };
    expect(age({ '8': 0.2, '5': 0.2 }, fake)).toEqual(['<result.age.range {"age":5,"min":5,"max":8}>']);
    expect(age({ '50': 0.34 }, fake)).toEqual(['<result.age.single {"age":50}>']);
  });

  it.each(['ja', 'ar', 'de', 'es', 'zh-Hant'] as const)('equals the native concatenation of the %s fragments (FR-005)', (locale) => {
    const c = ctx(locale);
    const m = c.messages;
    const digits = (n: number) => formatNumber(n, locale);
    expect(age({ '8': 0.2, '5': 0.1, '12': 0.05 }, c)).toEqual([
      `${m('result.apparent_age')} ${digits(8)} ${m('result.years')} (${digits(5)} ${m('result.to')} ${digits(12)})`,
    ]);
    expect(age({ '50': 0.34 }, c)).toEqual([`${m('result.apparent_age')} ${digits(50)}`]);
  });

  it('uses the locale digits where CLDR defaults to non-Latin digits (A-10)', () => {
    expect(age({ '50': 0.34 }, ctx('ar-EG'))[0]).toContain('٥٠');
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
