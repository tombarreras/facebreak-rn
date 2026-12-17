import { describe, expect, it } from '@jest/globals';

import { EN } from '../i18n/en.ts';
import { AGE_MODEL5_LABELS } from '../models/labels.ts';
import { AGE, ageLines } from './age.ts';

/** Scores for every AgeModel5 label: `given` and 0 elsewhere. */
function scores(given: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const label of AGE_MODEL5_LABELS) out[label] = given[label] ?? 0;
  return out;
}

describe('ageLines (FR-019, research A-8)', () => {
  it('gives a single age when one label covers more than 33%', () => {
    expect(ageLines(scores({ '8': 0.9, '12': 0.1 }), AGE_MODEL5_LABELS, EN)).toEqual(['Apparent age: 8']);
  });

  it('gives the range of the labels that together pass 33%', () => {
    expect(ageLines(scores({ '8': 0.2, '5': 0.1, '12': 0.05, '40': 0.01 }), AGE_MODEL5_LABELS, EN)).toEqual([
      'Apparent age: 8 years (5 to 12)',
    ]);
  });

  it('treats Infant as 0 in the headline and the range', () => {
    expect(ageLines(scores({ Infant: 0.5 }), AGE_MODEL5_LABELS, EN)).toEqual(['Apparent age: 0']);
    expect(ageLines(scores({ Infant: 0.3, '3': 0.2 }), AGE_MODEL5_LABELS, EN)).toEqual(['Apparent age: 0 years (0 to 3)']);
  });

  it('does not stop at exactly 0.33 (strictly greater, float32)', () => {
    // 0.33 alone is not > 0.33 in float32, so the walk continues to the next label.
    expect(ageLines(scores({ '20': 0.33, '30': 0.01 }), AGE_MODEL5_LABELS, EN)).toEqual(['Apparent age: 20 years (20 to 30)']);
  });

  it('breaks ties in model label order (stable sort)', () => {
    // "10" comes before "9" in the model's label order.
    expect(ageLines(scores({ '9': 0.4, '10': 0.4 }), AGE_MODEL5_LABELS, EN)).toEqual(['Apparent age: 10']);
  });

  it('uses the message keys age.apparent, age.years and age.to', () => {
    const fake = (key: string) => `<${key}>`;
    expect(ageLines(scores({ '8': 0.2, '5': 0.2 }), AGE_MODEL5_LABELS, fake)).toEqual(['<age.apparent> 5 <age.years> (5 <age.to> 8)']);
  });

  it('returns nothing for no scores', () => {
    expect(ageLines({}, AGE_MODEL5_LABELS, EN)).toEqual([]);
  });
});

describe('AGE.display', () => {
  it('gives the same lines from a Map of averaged scores', () => {
    const s = scores({ '8': 0.2, '5': 0.1, '12': 0.05 });
    expect(AGE.display(new Map([['AgeModel5', s]]), EN)).toEqual(ageLines(s, AGE_MODEL5_LABELS, EN));
    expect(AGE.display(new Map(), EN)).toEqual([]);
  });

  it('has the 101 AgeModel5 labels in model order', () => {
    expect(AGE_MODEL5_LABELS).toHaveLength(101);
    expect(AGE_MODEL5_LABELS.slice(0, 3)).toEqual(['1', '10', '100']);
    expect(AGE_MODEL5_LABELS.at(-1)).toBe('Infant');
  });
});
