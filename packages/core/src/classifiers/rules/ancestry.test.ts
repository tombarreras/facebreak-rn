import { describe, expect, it } from '@jest/globals';

import { ancestryLines } from './ancestry.ts';
import { ctx, NBSP, nextDown, vec } from './test-context.ts';

const WE = 'Western Europe (France and Germany)';
const EN_ = 'England';
const lines = (given: Record<string, number>, c = ctx()) => ancestryLines(vec('AncestryModel9', given), c);

describe('ancestryLines (A.1, FR-012)', () => {
  it('keeps regions at 0.0625 or more and rescales over them, in score order', () => {
    expect(lines({ [WE]: 0.6, [EN_]: 0.2, China: 0.05 })).toEqual([`${WE} (75%)`, `${EN_} (25%)`]);
  });

  it('keeps a score of exactly 0.0625 and drops the float32 just below (Double literal)', () => {
    expect(Math.fround(0.0625)).toBe(0.0625);
    expect(lines({ [WE]: 0.5, China: 0.0625 })).toEqual([`${WE} (89%)`, 'China (11%)']);
    expect(lines({ [WE]: 0.5, China: nextDown(0.0625) })).toEqual([`${WE} (100%)`]);
  });

  it('shows labels as is in English and through result.ancestry_* in Spanish', () => {
    expect(lines({ 'North America': 1 })).toEqual(['North America (100%)']);
    expect(lines({ [WE]: 1 }, ctx('es'))).toEqual([`Europa Occidental (Francia y Alemania) (100${NBSP}%)`]);
  });

  it('keeps label order on ties', () => {
    expect(lines({ [WE]: 0.25, China: 0.25 })).toEqual(['China (50%)', `${WE} (50%)`]);
  });

  it('gives Unknown when no region reaches 0.0625, or the vector is empty or zero (D6)', () => {
    expect(lines({ [WE]: 0.06, China: 0.06 })).toEqual(['Unknown']);
    expect(lines({})).toEqual(['Unknown']);
    expect(ancestryLines([], ctx())).toEqual(['Unknown']);
  });
});
