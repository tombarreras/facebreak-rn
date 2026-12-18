import { describe, expect, it } from '@jest/globals';

import { toScoreVector } from './common.ts';
import { ctx, NBSP } from './test-context.ts';
import { emotionsLines, genderLines } from './top-two.ts';

describe('emotionsLines (A.4, FR-015)', () => {
  it('rescales the top two (input already trimmed to two) over their sum', () => {
    expect(emotionsLines(toScoreVector('EmotionsModel1600', { Happy: 0.6, Sad: 0.2 }), ctx())).toEqual(['Happy (75%)', 'Sad (25%)']);
  });

  it('takes only the top two of a full vector', () => {
    expect(emotionsLines(toScoreVector('EmotionsModel1600', { Happy: 0.5, Sad: 0.3, Angry: 0.2 }), ctx())).toEqual(['Happy (62%)', 'Sad (38%)']);
  });

  it('keeps label order on ties', () => {
    expect(emotionsLines(toScoreVector('EmotionsModel1600', { Surprised: 0.4, Angry: 0.4 }), ctx())).toEqual(['Angry (50%)', 'Surprised (50%)']);
  });

  it('uses both forms in es', () => {
    const v = toScoreVector('EmotionsModel1600', { Happy: 0.5, Serious: 0.5 });
    expect(emotionsLines(v, ctx('es', 'feminine'))).toEqual([`Feliz (50${NBSP}%)`, `Seria (50${NBSP}%)`]);
    expect(emotionsLines(v, ctx('es', 'masculine'))).toEqual([`Feliz (50${NBSP}%)`, `Serio (50${NBSP}%)`]);
  });

  it('gives Unknown for a zero sum or no labels (D6)', () => {
    expect(emotionsLines(toScoreVector('EmotionsModel1600', { Happy: 0, Sad: 0 }), ctx())).toEqual(['Unknown']);
    expect(emotionsLines([], ctx())).toEqual(['Unknown']);
  });
});

describe('genderLines (A.4, FR-015)', () => {
  it('rescales both labels', () => {
    expect(genderLines(toScoreVector('GenderModel2', { Female: 0.3, Male: 0.1 }), ctx())).toEqual(['Female (75%)', 'Male (25%)']);
  });

  it('puts Female first on a tie (label order)', () => {
    expect(genderLines(toScoreVector('GenderModel2', { Female: 0.5, Male: 0.5 }), ctx())).toEqual(['Female (50%)', 'Male (50%)']);
  });

  it('uses the imported Femenina/Masculino text in es', () => {
    expect(genderLines(toScoreVector('GenderModel2', { Female: 0.9, Male: 0.1 }), ctx('es', 'feminine'))).toEqual([`Femenina (90${NBSP}%)`, `Masculina (10${NBSP}%)`]);
    expect(genderLines(toScoreVector('GenderModel2', { Female: 0.1, Male: 0.9 }), ctx('es', 'masculine'))).toEqual([`Masculino (90${NBSP}%)`, `Femenino (10${NBSP}%)`]);
  });

  it('gives Unknown for a zero sum (D6)', () => {
    expect(genderLines(toScoreVector('GenderModel2', { Female: 0, Male: 0 }), ctx())).toEqual(['Unknown']);
  });
});
