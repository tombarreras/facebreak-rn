import { describe, expect, it } from '@jest/globals';

import { hairStyleLines } from './hair-style.ts';
import { ctx, NBSP, nextDown, vec } from './test-context.ts';

const style = (given: Record<string, number>, c = ctx()) => hairStyleLines(vec('HairStyleModel4', given), c);

/** The internal name "Hairless" is the model label "Bald". */
const modelLabel = (name: string): string => (name === 'Hairless' ? 'Bald' : name);
const SHOWN: Record<string, string> = { Hairless: 'Bald', Long: 'Long Hair', "Men's Medium": 'Medium-Length Hair', "Women's Medium": 'Medium-Length Hair', "Women's Short": 'Short Hair' };
const shown = (name: string): string => SHOWN[name] ?? name;

// Table A.8.1 (spec Appendix A), English names, ordered pairs.
const A81: Record<string, [string, string][]> = {
  Afro: [['Hairless', 'Thin Afro'], ['Bob', 'Afro Bob'], ['Buzz Cut', 'Short Afro'], ['Curly', 'Loosely-Curled Afro'], ["Men's Medium", 'Medium-Length Afro'], ['Mohawk', 'Afro Mohawk'], ['Long', 'Long Afro'], ['Pixie', 'Afro Pixie']],
  Hairless: [['Afro', 'Thin Afro'], ['Buzz Cut', 'Shaved or Balding'], ['Curly', 'Thin, Curly Hair'], ["Men's Medium", 'Thin, Medium-Length Hair'], ['Long', 'Long, Thin Hair'], ["Women's Medium", 'Thin, Medium-Length Hair'], ["Women's Short", 'Short, Thin Hair']],
  Bob: [['Afro', 'Afro Bob'], ['Curly', 'Bob with Curl'], ['Long', 'Long Bob'], ["Men's Medium", 'Tousled Bob'], ['Pixie', 'Pixie Bob'], ["Women's Medium", 'Medium Bob'], ["Women's Short", 'Short Bob']],
  Braids: [['Curly', 'Thick Braids']],
  'Buzz Cut': [['Afro', 'Short Afro'], ['Hairless', 'Very Short Hair'], ["Men's Medium", 'Short Hair']],
  Curly: [['Afro', 'Tightly-Curled'], ['Hairless', 'Thin, Curly Hair'], ['Bob', 'Curly Bob'], ['Braids', 'Thick Braids'], ['Long', 'Long, Curly Hair'], ["Men's Medium", 'Medium-Length, Curly Hair'], ['Mohawk', 'Curly Mohawk'], ['Mullet', 'Curly Mullet'], ['Pig Tails', 'Loosely-Curled Hair'], ['Pixie', 'Curly Pixie'], ["Women's Medium", 'Medium-Length, Curly Hair'], ["Women's Short", 'Short, Curly Hair']],
  Long: [['Hairless', 'Long, Thin Hair'], ['Bob', 'Long Bob'], ['Curly', 'Long Hair with Curl'], ['Mullet', 'Long Mullet'], ["Women's Medium", 'Medium-Long Hair'], ["Men's Medium", 'Medium-Long Hair']],
  "Men's Medium": [['Afro', 'Medium-Length Afro'], ['Hairless', 'Thin, Medium-Length Hair'], ['Bob', 'Medium Bob'], ['Buzz Cut', 'Short Hair'], ['Curly', 'Medium-Length, Curly Hair'], ['Long', 'Medium-Long Hair'], ['Mullet', 'Medium-Length Mullet'], ['Pixie', 'Tousled Pixie'], ["Women's Short", 'Short Hair']],
  Mohawk: [['Afro', 'Afro Mohawk'], ['Curly', 'Curly Mohawk'], ['Pixie', 'Pixie Mohawk']],
  Mullet: [['Curly', 'Curly Mullet'], ['Long', 'Long Mullet'], ["Men's Medium", 'Medium-Length Mullet'], ['Pixie', 'Pixie Mullet'], ["Women's Medium", 'Medium-Length Mullet'], ["Women's Short", 'Short Mullet']],
  Pixie: [['Afro', 'Afro Pixie'], ['Bob', 'Bob Pixie'], ['Curly', 'Curly Pixie'], ["Men's Medium", 'Tousled Pixie'], ['Mohawk', 'Pixie Mohawk'], ['Mullet', 'Pixie Mullet']],
  "Women's Medium": [['Hairless', 'Thin, Medium-Length Hair'], ['Bob', 'Medium Bob'], ['Curly', 'Medium-Length, Curly Hair'], ['Long', 'Medium-Long Hair'], ['Mullet', 'Medium-Length Mullet']],
  "Women's Short": [['Hairless', 'Thin, Short Hair'], ['Bob', 'Short Bob'], ['Curly', 'Short, Curly Hair'], ["Men's Medium", 'Short Hair'], ['Mullet', 'Short Mullet']],
};
const PAIRS = Object.entries(A81).flatMap(([first, seconds]) => seconds.map(([second, name]) => [first, second, name] as const));

describe('hairStyleLines (A.8, FR-019)', () => {
  it('has all 78 pairs of A.8.1 in this test', () => {
    expect(PAIRS).toHaveLength(78);
  });

  it.each(PAIRS)('A.8.1 %s then %s is %s', (first, second, name) => {
    expect(style({ [modelLabel(first)]: 0.6, [modelLabel(second)]: 0.3 })).toEqual([`${name} (67% ${shown(first)} / 33% ${shown(second)})`]);
  });

  it('gives two lines for a pair not in the table, including a reversed pair that is absent', () => {
    expect(style({ 'Hair Bun': 0.6, Bob: 0.3 })).toEqual(['Hair Bun (67%)', 'Bob (33%)']);
    expect(style({ 'Pig Tails': 0.6, Curly: 0.3 })).toEqual(['Pig Tails (67%)', 'Curly (33%)']);
    expect(style({ Afro: 0.6, Braids: 0.3 })).toEqual(['Afro (67%)', 'Braids (33%)']);
  });

  it('shows the renamed single styles', () => {
    expect(style({ Bald: 0.9 })).toEqual(['Bald (100%)']);
    expect(style({ Long: 0.9 })).toEqual(['Long Hair (100%)']);
    expect(style({ "Men's Medium": 0.9 })).toEqual(['Medium-Length Hair (100%)']);
    expect(style({ "Women's Medium": 0.9 })).toEqual(['Medium-Length Hair (100%)']);
    expect(style({ "Women's Short": 0.9 })).toEqual(['Short Hair (100%)']);
  });

  it('keeps styles at 0.05 or more (the float32 0.05 is above the Double literal) and drops the one below', () => {
    expect(Math.fround(0.05)).toBeGreaterThan(0.05);
    expect(style({ Afro: 0.95, Bob: 0.05 })).toEqual(['Afro (95%)', '', 'Hint of:', 'Bob (5%)']);
    expect(style({ Afro: 0.95, Bob: nextDown(Math.fround(0.05)) })).toEqual(['Afro (100%)']);
  });

  it('counts main styles from the scores before rescaling, at 0.10 both ways, at least one', () => {
    // Bob at 0.1f (above 0.1) is a main style: a compound.
    expect(style({ Afro: 0.5, Bob: 0.1 })).toEqual(['Afro Bob (83% Afro / 17% Bob)']);
    // Just below 0.1 it is a hint.
    expect(style({ Afro: 0.5, Bob: nextDown(Math.fround(0.1)) })).toEqual(['Afro (83%)', '', 'Hint of:', 'Bob (17%)']);
    // Nothing reaches 0.10: the first style is still the main one.
    expect(style({ Afro: 0.09, Bob: 0.08, Braids: 0.07 })).toEqual(['Afro (38%)', '', 'Hint of:', 'Bob (33%)', 'Braids (29%)']);
  });

  it('uses compounds inside the hints and lists further styles singly', () => {
    expect(style({ Long: 0.6, Afro: 0.09, Bob: 0.08, Pixie: 0.07 })).toEqual([
      'Long Hair (71%)',
      '',
      'Hint of:',
      'Afro Bob (11% Afro / 10% Bob)',
      'Pixie (8%)',
    ]);
    expect(style({ Curly: 0.5, Long: 0.3, Mullet: 0.15 })).toEqual(['Long, Curly Hair (53% Curly / 32% Long Hair)', 'Mullet (16%)']);
  });

  it('uses the Spanish strings in es', () => {
    expect(style({ Afro: 0.6, Bob: 0.3 }, ctx('es'))[0]).toMatch(new RegExp(`^.+ \\(67${NBSP}% Afro / 33${NBSP}% .+\\)$`));
  });

  it('gives Unknown when nothing is kept (D6)', () => {
    expect(style({ Afro: 0.04 })).toEqual(['Unknown']);
    expect(style({})).toEqual(['Unknown']);
  });
});
