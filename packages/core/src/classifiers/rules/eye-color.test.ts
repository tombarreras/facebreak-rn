import { describe, expect, it } from '@jest/globals';

import { eyeColorLines } from './eye-color.ts';
import { ctx, NBSP, nextUp, vec } from './test-context.ts';

const eyes = (given: Record<string, number>, c = ctx()) => eyeColorLines(vec('EyeColorModel3', given), c);

describe('eyeColorLines (A.5, FR-016)', () => {
  it('says "No eyes detected" when Closed Eyes is top above 0.5', () => {
    expect(eyes({ 'Closed Eyes': 0.6, 'Blue Eyes': 0.4 })).toEqual(['No eyes detected']);
    expect(eyes({ 'Closed Eyes': nextUp(0.5), 'Blue Eyes': 0.4 })).toEqual(['No eyes detected']);
  });

  it('drops Closed Eyes at exactly 0.5 (not > 0.5) and reads the open colours', () => {
    expect(eyes({ 'Closed Eyes': 0.5, 'Blue Eyes': 0.45, 'Brown Eyes': 0.05 })).toEqual(['Pure Blue (100%)']);
  });

  it('gives Pure X for one colour, for each colour', () => {
    expect(eyes({ 'Blue Eyes': 0.9, 'Grey Eyes': 0.1 })).toEqual(['Pure Blue (100%)']);
    expect(eyes({ 'Brown Eyes': 0.9 })).toEqual(['Pure Brown (100%)']);
    expect(eyes({ 'Green Eyes': 0.86, 'Grey Eyes': 0.14 })).toEqual(['Pure Green (100%)']);
    expect(eyes({ 'Grey Eyes': 1 })).toEqual(['Pure Grey (100%)']);
  });

  it('stops taking colours at 0.85 of the open sum (>=), both ways', () => {
    // 0.85 / 1.0: the double sum of the float32 0.85 is just above 0.85, so one colour is enough.
    expect(Math.fround(0.85)).toBeGreaterThan(0.85);
    expect(eyes({ 'Green Eyes': 0.85, 'Grey Eyes': 0.15 })).toEqual(['Pure Green (100%)']);
    // 0.84 is below: a second colour is taken.
    expect(eyes({ 'Green Eyes': 0.84, 'Grey Eyes': 0.16 })).toEqual(['Green-Grey (84%/16%)']);
  });

  it('gives Brown/Blue in either order as a main colour and a Trace line', () => {
    expect(eyes({ 'Brown Eyes': 0.6, 'Blue Eyes': 0.4 })).toEqual(['Brown (60%)', 'Trace of Blue (40%)']);
    expect(eyes({ 'Blue Eyes': 0.6, 'Brown Eyes': 0.4 })).toEqual(['Blue (60%)', 'Trace of Brown (40%)']);
  });

  it('joins other pairs as X-Y (a%/b%)', () => {
    expect(eyes({ 'Green Eyes': 0.5, 'Blue Eyes': 0.5 })).toEqual(['Blue-Green (50%/50%)']);
    expect(eyes({ 'Grey Eyes': 0.7, 'Brown Eyes': 0.3 })).toEqual(['Grey-Brown (70%/30%)']);
  });

  it('adds Trace lines for a third and fourth colour, at most four', () => {
    expect(eyes({ 'Green Eyes': 0.5, 'Grey Eyes': 0.3, 'Blue Eyes': 0.2 })).toEqual(['Green-Grey (50%/30%)', 'Trace of Blue (20%)']);
    expect(eyes({ 'Green Eyes': 0.3, 'Grey Eyes': 0.25, 'Blue Eyes': 0.25, 'Brown Eyes': 0.2 })).toEqual([
      'Green-Blue (30%/25%)',
      'Trace of Grey (25%)',
      'Trace of Brown (20%)',
    ]);
  });

  it('rescales the taken colours over their double sum', () => {
    expect(eyes({ 'Brown Eyes': 0.45, 'Blue Eyes': 0.45, 'Green Eyes': 0.1 })).toEqual(['Blue (50%)', 'Trace of Brown (50%)']);
  });

  it('uses the Spanish strings in es', () => {
    expect(eyes({ 'Brown Eyes': 0.6, 'Blue Eyes': 0.4 }, ctx('es'))).toEqual([`Marrón (60${NBSP}%)`, `Rastro de Azul (40${NBSP}%)`]);
  });

  it('says "No eyes detected" for a zero open sum or an empty vector (D6)', () => {
    expect(eyes({})).toEqual(['No eyes detected']);
    expect(eyes({ 'Closed Eyes': 0.4 })).toEqual(['No eyes detected']);
    expect(eyeColorLines([], ctx())).toEqual(['No eyes detected']);
  });
});
