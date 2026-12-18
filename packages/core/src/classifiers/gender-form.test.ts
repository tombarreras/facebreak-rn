import { describe, expect, it } from '@jest/globals';

import { genderFormOf } from './gender-form.ts';
import { toScoreVector } from './rules/common.ts';

const form = (female: number, male: number) => genderFormOf(toScoreVector('GenderModel2', { Female: female, Male: male }));

describe('genderFormOf (FR-026)', () => {
  it('is feminine iff Female is the top label', () => {
    expect(form(0.7, 0.3)).toBe('feminine');
    expect(form(0.3, 0.7)).toBe('masculine');
  });

  it('gives feminine on a tie (label order, stable sort)', () => {
    expect(form(0.5, 0.5)).toBe('feminine');
  });

  it('gives masculine when the labels are missing', () => {
    expect(genderFormOf([])).toBe('masculine');
    expect(genderFormOf(toScoreVector('GenderModel2', { Male: 0.2 }))).toBe('masculine');
  });
});
