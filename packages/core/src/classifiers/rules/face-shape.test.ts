import { describe, expect, it } from '@jest/globals';

import type { ScoreEntry } from './common.ts';
import { FACE_SHAPE_WEIGHTS, faceShapeGroups, faceShapeLines, weightedFaceShapes } from './face-shape.ts';
import { ctx, float32AtOrAbove, float32Below, NBSP, nextDown, vec } from './test-context.ts';

/** A raw vector whose weighted, rescaled shares are (about) the given ones. */
function fromShares(shares: Record<string, number>): ReturnType<typeof vec> {
  const raw: Record<string, number> = {};
  for (const [label, share] of Object.entries(shares)) raw[label] = share / (FACE_SHAPE_WEIGHTS[label] ?? 1);
  return vec('FaceShapeModel1000d', raw);
}

const groupsOf = (entries: [string, number][]) => {
  const groups = faceShapeGroups(entries.map(([label, score]) => ({ label, score: Math.fround(score) })));
  return Object.fromEntries(Object.entries(groups).map(([g, list]) => [g, list.map((e: ScoreEntry) => e.label)]));
};

describe('weightedFaceShapes (A.6 step 1)', () => {
  it('multiplies by the float32 weights, rescales over the float32 sum and re-sorts', () => {
    const w = weightedFaceShapes(vec('FaceShapeModel1000d', { Diamond: 0.5, Pear: 0.5 })) ?? [];
    const d = Math.fround(Math.fround(0.65) * 0.5);
    const p = Math.fround(Math.fround(1.15) * 0.5);
    const sum = Math.fround(Math.fround(Math.fround(0 + d) + p));
    expect(w.slice(0, 2)).toEqual([
      { label: 'Pear', score: Math.fround(p / sum) },
      { label: 'Diamond', score: Math.fround(d / sum) },
    ]);
  });

  it('has the native weights', () => {
    expect(FACE_SHAPE_WEIGHTS).toEqual({ Diamond: 0.65, Square: 0.9, Heart: 0.95, Oval: 0.95, Oblong: 1.0, Pear: 1.15, Round: 1.0 });
  });

  it('returns null for an all-zero vector', () => {
    expect(weightedFaceShapes(vec('FaceShapeModel1000d', {}))).toBeNull();
  });
});

describe('faceShapeGroups (A.6 steps 2 and 3)', () => {
  it.each([
    [0.4, 'VeryStrong', 'Strong'],
    [0.3, 'Strong', 'Regular'],
    [0.2, 'Regular', 'Slight'],
    [0.14, 'Slight', 'Unlike'],
    [0.07, 'Unlike', 'VeryUnlike'],
  ] as const)('puts the float32 at or above %s in %s and the one below in %s (Double literal)', (bound, upper, lower) => {
    expect(groupsOf([['Oval', float32AtOrAbove(bound)]])[upper]).toEqual(['Oval']);
    expect(groupsOf([['Oval', float32Below(bound)]])[lower]).toEqual(['Oval']);
  });

  it('promotes a member within 0.03 of the lowest member of the next group up, both ways', () => {
    const a = Math.fround(0.42);
    // The largest b in Strong whose float32 gap to a is still >= 0.03, and the next float32 up.
    let b = Math.fround(0.39);
    while (Math.fround(a - b) < 0.03) b = nextDown(b);
    expect(groupsOf([['Oval', a], ['Round', b]]).Strong).toEqual(['Round']);
    const closer = new Float32Array([b]);
    new Int32Array(closer.buffer)[0] = (new Int32Array(closer.buffer)[0] ?? 0) + 1;
    expect(Math.fround(a - (closer[0] ?? 0))).toBeLessThan(0.03);
    expect(groupsOf([['Oval', a], ['Round', closer[0] ?? 0]]).VeryStrong).toEqual(['Oval', 'Round']);
  });

  it('compares with the target group as it stands after earlier moves', () => {
    // Round moves into Very Strong, so Square compares with Round and moves too.
    expect(groupsOf([['Oval', 0.42], ['Round', 0.395], ['Square', 0.37]]).VeryStrong).toEqual(['Oval', 'Round', 'Square']);
    // Round left Strong empty, so Pear (Regular) cannot move although it is close to Round.
    const g = groupsOf([['Oval', 0.42], ['Round', 0.395], ['Pear', 0.29]]);
    expect(g.Strong).toEqual([]);
    expect(g.Regular).toEqual(['Pear']);
  });

  it('moves a member at most one group, and never moves Very Strong', () => {
    const g = groupsOf([['Oval', 0.5], ['Round', 0.31], ['Pear', 0.29]]);
    expect(g.VeryStrong).toEqual(['Oval']);
    expect(g.Strong).toEqual(['Round', 'Pear']);
  });

  it('does not move into an empty group', () => {
    expect(groupsOf([['Oval', 0.29], ['Round', 0.28]]).Regular).toEqual(['Oval', 'Round']);
  });
});

describe('faceShapeLines (A.6 step 4, FR-017)', () => {
  it('renders every group in order, with the D5 space and a blank line before Unlike', () => {
    expect(faceShapeLines(fromShares({ Oblong: 0.41, Round: 0.21, Pear: 0.15, Oval: 0.1, Heart: 0.08, Square: 0.03, Diamond: 0.02 }), ctx())).toEqual([
      'Very Strong Oblong (41%)',
      'Round (21%)',
      'Slightly: Pear (15%)',
      '',
      'Unlike: Oval, Heart (10%/8%)',
      'Very Unlike: Square, Diamond (3%/2%)',
    ]);
  });

  it('renders Strong and joins several Slight members', () => {
    expect(faceShapeLines(fromShares({ Oval: 0.34, Oblong: 0.22, Round: 0.16, Pear: 0.15, Heart: 0.08, Square: 0.03, Diamond: 0.02 }), ctx())).toEqual([
      'Strong Oval (34%)',
      'Oblong (22%)',
      'Slightly: Round, Pear (16%/15%)',
      '',
      'Unlike: Heart (8%)',
      'Very Unlike: Square, Diamond (3%/2%)',
    ]);
  });

  it('shows Slight members as plain lines when there is no Very Strong, Strong or Regular', () => {
    expect(faceShapeLines(fromShares({ Oblong: 0.19, Round: 0.18, Pear: 0.17, Oval: 0.16, Heart: 0.15, Square: 0.1, Diamond: 0.05 }), ctx())).toEqual([
      'Oblong (19%)',
      'Round (18%)',
      'Pear (17%)',
      'Oval (16%)',
      'Heart (15%)',
      '',
      'Unlike: Square (10%)',
      'Very Unlike: Diamond (5%)',
    ]);
  });

  it('adds no blank line when Unlike and Very Unlike are empty', () => {
    const lines = faceShapeLines(fromShares({ Oblong: 1 / 7, Round: 1 / 7, Pear: 1 / 7, Oval: 1 / 7, Heart: 1 / 7, Square: 1 / 7, Diamond: 1 / 7 }), ctx());
    expect(lines).toHaveLength(7);
    for (const line of lines) expect(line).toMatch(/^\w+ \(14%\)$/);
  });

  it('uses the Spanish strings in es', () => {
    expect(faceShapeLines(fromShares({ Oval: 0.34, Oblong: 0.22, Round: 0.16, Pear: 0.15, Heart: 0.08, Square: 0.03, Diamond: 0.02 }), ctx('es'))[2]).toBe(
      `Ligeramente: Redonda, Pera (16${NBSP}%/15${NBSP}%)`,
    );
  });

  it('gives Unknown for an all-zero vector (D6)', () => {
    expect(faceShapeLines(vec('FaceShapeModel1000d', {}), ctx())).toEqual(['Unknown']);
    expect(faceShapeLines([], ctx())).toEqual(['Unknown']);
  });
});
