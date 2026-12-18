import { describe, expect, it } from '@jest/globals';

import { ctx } from '../classifiers/rules/test-context.ts';
import { compareDisplay, expectedLines, formatMismatch } from './display-compare.ts';
import type { DisplayGoldenCase } from './display-schema.ts';

const face = { classifier: 'face-shape' as const };
const hair = { classifier: 'hair-color' as const };

describe('expectedLines (FR-024)', () => {
  it('D5 inserts the space before the bracket of a face-shape Slightly: line only', () => {
    expect(expectedLines(face, ['Oval (40%)', 'Slightly: Round, Square(8%/7%)'], ctx())).toEqual({ lines: ['Oval (40%)', 'Slightly: Round, Square (8%/7%)'], applied: ['D5-face-shape-slightly-space'] });
    expect(expectedLines(face, ['Ligeramente: Redonda(8 %)'], ctx('es')).lines).toEqual(['Ligeramente: Redonda (8 %)']);
  });

  it('D5 does not fire on other lines or classifiers', () => {
    for (const lines of [['Slightly: Round (8%)'], ['Unlike: Round, Square(8%/7%)'], ['Very Unlike: Pear(1%)']]) expect(expectedLines(face, lines, ctx())).toEqual({ lines, applied: [] });
    expect(expectedLines(hair, ['Slightly: Black(8%)'], ctx())).toEqual({ lines: ['Slightly: Black(8%)'], applied: [] });
  });

  it('D6 replaces empty or non-finite native output with the FR-023 line', () => {
    expect(expectedLines(hair, [], ctx())).toEqual({ lines: ['No hair detected'], applied: ['D6-empty-or-non-finite'] });
    expect(expectedLines(face, ['NaN%'], ctx()).lines).toEqual(['Unknown']);
    expect(expectedLines(face, ['Oval (∞%)'], ctx()).applied).toEqual(['D6-empty-or-non-finite']);
    expect(expectedLines(face, ['Oval (�%)'], ctx()).applied).toEqual(['D6-empty-or-non-finite']);
  });

  it('D6 does not fire on normal output', () => {
    expect(expectedLines(hair, ['Black (100%)'], ctx())).toEqual({ lines: ['Black (100%)'], applied: [] });
  });
});

describe('compareDisplay', () => {
  it('finds the first differing line, including blank lines and length differences', () => {
    expect(compareDisplay(['a', '', 'b'], ['a', '', 'b'])).toEqual({ equal: true });
    expect(compareDisplay(['a', '', 'b'], ['a', 'b'])).toEqual({ equal: false, index: 1, expected: '', actual: 'b' });
    expect(compareDisplay(['a'], ['a', 'b'])).toEqual({ equal: false, index: 1, expected: undefined, actual: 'b' });
    expect(compareDisplay(['a', 'b'], ['a'])).toEqual({ equal: false, index: 1, expected: 'b', actual: undefined });
  });
});

describe('formatMismatch', () => {
  it('names classifier, case, locale, form, the non-zero scores and the first differing line', () => {
    const c: DisplayGoldenCase = { id: 'hair-color/synthetic/a71-blond-red', classifier: 'hair-color', source: 'synthetic', locale: 'es', form: 'masculine', vectors: { HairColorModel8: [['Bald', 0], ['Blond', 0.55], ['Red', 0.33]] } };
    expect(formatMismatch(c, { equal: false, index: 0, expected: 'Rubio fresa (62 %)', actual: 'Rubio fresa (63 %)' })).toBe(
      [
        'display golden mismatch: classifier=hair-color case=hair-color/synthetic/a71-blond-red locale=es form=masculine',
        '  vectors: HairColorModel8 Blond=0.55 Red=0.33',
        '  line 0: expected "Rubio fresa (62 %)" got "Rubio fresa (63 %)"',
      ].join('\n'),
    );
    expect(formatMismatch(c, { equal: false, index: 2, expected: undefined, actual: 'x' })).toContain('expected (no line) got "x"');
  });
});
