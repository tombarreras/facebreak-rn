// The gender form of the wording (FR-026; contracts/classifiers.md § Gender form): feminine iff the
// top label of GenderModel2's unaveraged output is "Female". Native sorts with sortByDescending
// (stable), so a Female/Male tie gives Female (label order).
import type { GenderForm, ScoreVector } from './rules/common.ts';
import { sortDescending } from './rules/common.ts';

export function genderFormOf(genderScores: ScoreVector): GenderForm {
  return sortDescending(genderScores)[0]?.label === 'Female' ? 'feminine' : 'masculine';
}
