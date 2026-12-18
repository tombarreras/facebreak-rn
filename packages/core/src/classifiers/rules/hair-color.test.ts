import { describe, expect, it } from '@jest/globals';

import type { ScoreEntry } from './common.ts';
import { hairColorLines, mainHairColours, oneDominant, secondProminent, threeDominant, twoDominant } from './hair-color.ts';
import { ctx, NBSP, nextDown, nextUp, vec } from './test-context.ts';

const hair = (given: Record<string, number>, c = ctx()) => hairColorLines(vec('HairColorModel8', given), c);
const list = (...scores: number[]): ScoreEntry[] => scores.map((score, i) => ({ label: `c${i}`, score: Math.fround(score) }));

// Table A.7.1 (spec Appendix A), English names.
const A71: [string, string, string][] = [
  ['Black', 'Blue', 'Blue-Black'],
  ['Black', 'Purple', 'Violet Black'],
  ['Black', 'Brown', 'Deep Brown-Black'],
  ['Blond', 'White', 'Light Blond'],
  ['Blond', 'Brown', 'Medium Blond'],
  ['Blond', 'Red', 'Strawberry Blond'],
  ['Blond', 'Yellow', 'Light Yellow Blond'],
  ['Blond', 'Orange', 'Light Golden Blond'],
  ['Yellow', 'White', 'Light Yellow'],
  ['Yellow', 'Brown', 'Honey Yellow'],
  ['Yellow', 'Blond', 'Yellow Blond'],
  ['Brown', 'Black', 'Dark Brown'],
  ['Brown', 'Red', 'Red Brown'],
  ['Brown', 'Blond', 'Light Brown'],
  ['Brown', 'Purple', 'Plum Brown'],
  ['Brown', 'Yellow', 'Dark Honey Brown'],
  ['Brown', 'Orange', 'Dark Golden Brown'],
  ['Red', 'Blond', 'Natural Red'],
  ['Red', 'Black', 'Dark Red'],
  ['Red', 'Brown', 'Auburn Red'],
  ['Red', 'Pink', 'Raspberry Red'],
  ['Red', 'Purple', 'Crimson Red'],
  ['Red', 'Orange', 'Red-Orange'],
  ['Red', 'Neon Red', 'Brilliant Red'],
  ['Neon Red', 'Orange', 'Flaming Red'],
  ['Neon Red', 'Red', 'Brilliant Red'],
  ['Orange', 'Neon Red', 'Brilliant Red-Orange'],
  ['Orange', 'Red', 'Brilliant Strawberry Blond'],
  ['Orange', 'Blond', 'Bright Golden Blond'],
  ['Orange', 'Brown', 'Golden Brown'],
  ['Grey', 'White', 'Light Grey'],
];

// Table A.7.2 (spec Appendix A), English names; the pair is unordered.
const A72: [string, string, string][] = [
  ['Black', 'Blue', 'Midnight Blue'],
  ['Black', 'Purple', 'Dark Purple'],
  ['Black', 'White', 'Salt and Pepper'],
  ['Black', 'Grey', 'Salt and Pepper'],
  ['Black', 'Brown', 'Deep Brown'],
  ['Black', 'Red', 'Deep Red'],
  ['Black', 'Orange', 'Deep Orange'],
  ['Black', 'Neon Red', 'Dark Neon Red'],
  ['Blond', 'White', 'Platinum Blond'],
  ['Blond', 'Brown', 'Dark Blond'],
  ['Blond', 'Red', 'Light Red'],
  ['Blond', 'Yellow', 'Bright Blond'],
  ['Blond', 'Orange', 'Golden Blond'],
  ['Brown', 'Red', 'Cinnamon'],
  ['Red', 'Pink', 'Dark Pink'],
  ['Red', 'Purple', 'Maroon Red'],
  ['Red', 'Neon Red', 'Bright Red'],
  ['Red', 'Orange', 'Bright Red-Orange'],
  ['Grey', 'White', 'Grayish White'],
];

describe('predicates (A.7 step 3)', () => {
  it('oneDominant: one colour, or L0 > 1.5 × L1 (strict, double product)', () => {
    expect(oneDominant(list(0.4))).toBe(true);
    expect(oneDominant(list(0.375, 0.25))).toBe(false);
    expect(oneDominant(list(nextUp(0.375), 0.25))).toBe(true);
  });

  it('twoDominant: two colours, or L0 > 1.5 × L2', () => {
    expect(twoDominant(list(0.3, 0.3))).toBe(true);
    expect(twoDominant(list(0.375, 0.3, 0.25))).toBe(false);
    expect(twoDominant(list(nextUp(0.375), 0.3, 0.25))).toBe(true);
  });

  it('threeDominant: three colours, or L0 > 1.5 × L3', () => {
    expect(threeDominant(list(0.3, 0.3, 0.3))).toBe(true);
    expect(threeDominant(list(0.375, 0.3, 0.3, 0.25))).toBe(false);
    expect(threeDominant(list(nextUp(0.375), 0.3, 0.3, 0.25))).toBe(true);
  });

  it('secondProminent: L1 dominates the rest and L0 < 2 × L1 (strict)', () => {
    expect(secondProminent(list(0.5, 0.25))).toBe(false);
    expect(secondProminent(list(nextDown(0.5), 0.25))).toBe(true);
    expect(secondProminent(list(0.45, 0.25, 0.2))).toBe(false);
    expect(secondProminent(list(0.4))).toBe(false);
  });
});

describe('mainHairColours (A.7 step 2)', () => {
  it('keeps colours above 0.10 without Bald and rescales them', () => {
    expect(Math.fround(0.1)).toBeGreaterThan(0.1);
    const kept = mainHairColours(vec('HairColorModel8', { Bald: 0.3, Black: 0.5, Brown: 0.1, Red: nextDown(Math.fround(0.1)) }));
    expect(kept.map((e) => e.label)).toEqual(['Black', 'Brown']);
  });
});

describe('hairColorLines (A.7, FR-018)', () => {
  it('says "No hair detected" when Bald is top above 0.5, and reads the colours at exactly 0.5', () => {
    expect(hair({ Bald: 0.6, Black: 0.4 })).toEqual(['No hair detected']);
    expect(hair({ Bald: nextUp(0.5), Black: 0.4 })).toEqual(['No hair detected']);
    expect(hair({ Bald: 0.5, Black: 0.5 })).toEqual(['Pure Black (100%)']);
  });

  it('says "No hair detected" when no colour is above 0.10', () => {
    expect(hair({ Bald: 0.4, Black: 0.09, Brown: nextDown(Math.fround(0.1)) })).toEqual(['No hair detected']);
    expect(hair({})).toEqual(['No hair detected']);
    expect(hairColorLines([], ctx())).toEqual(['No hair detected']);
  });

  it.each([
    ['Black', 'Pure Black (100%)'],
    ['Blond', 'True Blond (100%)'],
    ['Brown', 'Pure Brown (100%)'],
    ['Red', 'True Red (100%)'],
    ['Green', 'Green (100%)'],
    ['Neon Red', 'Neon Red (100%)'],
  ])('names a single %s colour %s', (colour, line) => {
    expect(hair({ [colour]: 0.9 })).toEqual([line]);
  });

  it.each(A71)('A.7.1 %s with a prominent %s is %s', (primary, secondary, name) => {
    expect(hair({ [primary]: 0.62, [secondary]: 0.38 })).toEqual([`${name} (62% ${primary} / 38% ${secondary})`]);
  });

  it('uses "with a hint of" for a prominent pair not in A.7.1', () => {
    expect(hair({ Green: 0.62, Blue: 0.38 })).toEqual(['Green with a hint of Blue (62% Green / 38% Blue)']);
    expect(hair({ Blue: 0.62, Black: 0.38 })).toEqual(['Blue with a hint of Black (62% Blue / 38% Black)']);
  });

  it.each(A72)('A.7.2 %s and %s together are %s, in either order', (a, b, name) => {
    expect(hair({ [a]: 0.55, [b]: 0.45 })).toEqual([`${name} (55% ${a} / 45% ${b})`]);
    expect(hair({ [b]: 0.55, [a]: 0.45 })).toEqual([`${name} (55% ${b} / 45% ${a})`]);
  });

  it('lets the first group containing a colour decide, else the "and" form', () => {
    // Black's group comes first and has no Blond partner.
    expect(hair({ Blond: 0.55, Black: 0.45 })).toEqual(['Blond and Black (55% Blond / 45% Black)']);
    // Blond's group comes before Brown's.
    expect(hair({ Brown: 0.55, Blond: 0.45 })).toEqual(['Dark Blond (55% Brown / 45% Blond)']);
    // Red's group has no Grey partner, so Grey's group is never checked.
    expect(hair({ Red: 0.55, Grey: 0.45 })).toEqual(['Red and Grey (55% Red / 45% Grey)']);
    expect(hair({ Green: 0.55, Blue: 0.45 })).toEqual(['Green and Blue (55% Green / 45% Blue)']);
  });

  it('adds Touch of the rest after a dominant colour', () => {
    expect(hair({ Black: 0.7, Brown: 0.17, Red: 0.13 })).toEqual(['Black (70%)', 'Touch of Cinnamon (17% Brown / 13% Red)']);
  });

  it('recurses with "Trace of " after the first level', () => {
    expect(hair({ Black: 0.55, Brown: 0.2, Red: 0.14, Blond: 0.11 })).toEqual([
      'Black (55%)',
      'Touch of Cinnamon (20% Brown / 14% Red)',
      'Trace of Blond (11%)',
    ]);
    expect(hair({ Black: 0.5, Brown: 0.24, Red: 0.15, Blond: 0.11 })).toEqual(['Black (50%)', 'Touch of Brown (24%)', 'Trace of Light Red (15% Red / 11% Blond)']);
  });

  it('uses the prominent-secondary name inside the rest', () => {
    expect(hair({ Black: 0.68, Brown: 0.2, Red: 0.12 })).toEqual(['Black (68%)', 'Touch of Red Brown (20% Brown / 12% Red)']);
  });

  it('follows a prominent pair with the rest', () => {
    expect(hair({ Blond: 0.48, Red: 0.3, Brown: 0.11, White: 0.11 })).toEqual([
      'Strawberry Blond (48% Blond / 30% Red)',
      'Touch of Brown and White (11% Brown / 11% White)',
    ]);
  });

  it('lists three dominant colours, then the rest', () => {
    expect(hair({ Black: 0.3, Brown: 0.28, Red: 0.26, Blond: 0.16 })).toEqual(['Black (30%)', 'Brown (28%)', 'Red (26%)', 'Touch of Blond (16%)']);
    expect(hair({ Black: 0.43, Blond: 0.16, Brown: 0.154, Red: 0.15, White: 0.106 })).toEqual([
      'Black (43%)',
      'Touch of Blond (16%)',
      'Touch of Brown (15%)',
      'Touch of Red (15%)',
      'Trace of White (11%)',
    ]);
  });

  it('lists every colour when none dominates, at both levels', () => {
    expect(hair({ Black: 0.22, Blond: 0.2, Brown: 0.2, Red: 0.19, White: 0.19 })).toEqual(['Black (22%)', 'Blond (20%)', 'Brown (20%)', 'Red (19%)', 'White (19%)']);
    expect(hair({ Black: 0.5, Blond: 0.13, Brown: 0.13, Red: 0.12, White: 0.12 })).toEqual([
      'Black (50%)',
      'Touch of Blond (13%)',
      'Touch of Brown (13%)',
      'Touch of Red (12%)',
      'Touch of White (12%)',
    ]);
  });

  it('uses the native Spanish prefixes: "Un toque de" without a space, and the translated "Trazas de " (research A-21)', () => {
    expect(hair({ Black: 0.55, Brown: 0.2, Red: 0.14, Blond: 0.11 }, ctx('es'))).toEqual([
      `Negro (55${NBSP}%)`,
      `Un toque deCanela (20${NBSP}% Marrón / 14${NBSP}% Rojo)`,
      `Trazas de Rubio (11${NBSP}%)`,
    ]);
  });
});
