import { describe, expect, it } from '@jest/globals';

import { MODEL_LABELS } from '../../models/labels.ts';
import { characterLines } from './character.ts';
import { displayName } from './common.ts';
import { ctx, NBSP, nextDown, vec } from './test-context.ts';

const character = (given: Record<string, number>, c = ctx()) => characterLines(vec('CharacterModel4', given), c, 'character');
const flaws = (given: Record<string, number>, c = ctx()) => characterLines(vec('CharacterFlawsModel3', given), c, 'character-flaws');

describe('characterLines (A.3, FR-014)', () => {
  it('keeps labels at 0.04 or more and rescales over them', () => {
    expect(character({ Kind: 0.6, Wise: 0.2, Honest: 0.03 })).toEqual(['Kind (75%)', 'Wise (25%)']);
  });

  it('drops the float32 nearest 0.04, which is below the Double literal, and keeps the next one up', () => {
    const at = Math.fround(0.04);
    expect(at).toBeLessThan(0.04);
    expect(character({ Kind: 0.5, Wise: at })).toEqual(['Kind (100%)']);
    const above = new Float32Array([at]);
    new Int32Array(above.buffer)[0] = (new Int32Array(above.buffer)[0] ?? 0) + 1;
    expect(character({ Kind: 0.5, Wise: above[0] ?? 0 })).toEqual(['Kind (93%)', 'Wise (7%)']);
    expect(character({ Kind: 0.5, Wise: nextDown(at) })).toEqual(['Kind (100%)']);
  });

  it('renames Beautiful, Cranky and Timid', () => {
    expect(character({ Beautiful: 1 })).toEqual(['Classically Beautiful (100%)']);
    expect(flaws({ Cranky: 0.5, Timid: 0.5 })).toEqual(['Cantankerous (50%)', 'Anxious (50%)']);
  });

  it('has a display name for every label of both models (none is Unknown)', () => {
    for (const model of ['CharacterModel4', 'CharacterFlawsModel3'] as const) {
      for (const label of MODEL_LABELS[model]) {
        for (const c of [ctx(), ctx('es', 'masculine'), ctx('es', 'feminine')]) expect(displayName(model, label, c)).not.toMatch(/^(Unknown|Desconocido)$/);
      }
    }
  });

  it('uses the _feminine strings for the feminine form and _masculine otherwise (FR-027)', () => {
    expect(character({ Honest: 1 }, ctx('es', 'feminine'))).toEqual([`Honesta (100${NBSP}%)`]);
    expect(character({ Honest: 1 }, ctx('es', 'masculine'))).toEqual([`Honesto (100${NBSP}%)`]);
    expect(flaws({ Cranky: 1 }, ctx('es', 'masculine'))).toEqual([`Malhumorado (100${NBSP}%)`]);
    expect(character({ Honest: 1 }, ctx('en', 'feminine'))).toEqual(['Honest (100%)']);
  });

  it('keeps label order on ties', () => {
    expect(flaws({ Wild: 0.3, Bossy: 0.3 })).toEqual(['Bossy (50%)', 'Wild (50%)']);
  });

  it('gives Unknown when nothing reaches 0.04 (D6)', () => {
    expect(character({ Kind: 0.03 })).toEqual(['Unknown']);
    expect(flaws({})).toEqual(['Unknown']);
    expect(characterLines([], ctx('es'))).toEqual(['Desconocido']);
  });
});
