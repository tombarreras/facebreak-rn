// The Age display rule, ported from the native AgeClassifierProcessor (FR-019, research A-8).
// 003 owns the definitive rule and its golden tests and supersedes this one if they differ.
import type { Messages } from '../i18n/messages.ts';
import { AGE_MODEL5_LABELS } from '../models/labels.ts';
import type { ModelName } from '../models/model-names.ts';
import type { ClassifierDefinition, Scores } from './definition.ts';

const AGE_MODEL: ModelName = 'AgeModel5';
const RANGE_THRESHOLD = Math.fround(0.33);

function ageOf(label: string): number {
  if (label === 'Infant') return 0;
  const age = Number.parseInt(label, 10);
  return Number.isFinite(age) ? age : 0;
}

/**
 * The Age result lines for averaged scores. `labels` gives the model label order, used to break
 * score ties (stable sort, as Kotlin's sortByDescending). Labels missing from `averaged` are skipped.
 */
export function ageLines(averaged: Scores, labels: readonly string[], messages: Messages): string[] {
  const entries = labels
    .filter((label) => averaged[label] !== undefined)
    .map((label, index) => ({ label, score: averaged[label] ?? 0, index }));
  if (entries.length === 0) return [];
  entries.sort((a, b) => b.score - a.score || a.index - b.index);

  const likely = ageOf(entries[0]?.label ?? '');
  let minAge = 100;
  let maxAge = 0;
  let total = Math.fround(0);
  for (const entry of entries) {
    total = Math.fround(total + Math.fround(entry.score));
    const age = ageOf(entry.label);
    if (minAge > age) minAge = age;
    if (maxAge < age) maxAge = age;
    if (total > RANGE_THRESHOLD) break;
  }

  const apparent = messages('age.apparent');
  if (minAge === maxAge) return [`${apparent} ${likely}`];
  return [`${apparent} ${likely} ${messages('age.years')} (${minAge} ${messages('age.to')} ${maxAge})`];
}

export const AGE: ClassifierDefinition = {
  id: 'age',
  nameKey: 'classifier.age',
  models: [{ model: AGE_MODEL, cropMode: 'shoulders' }],
  primaryCropMode: 'shoulders',
  display(averaged, messages) {
    const scores = averaged.get(AGE_MODEL);
    // Object.keys would put the numeric labels first; the model's own order breaks ties.
    return scores ? ageLines(scores, AGE_MODEL5_LABELS, messages) : [];
  },
};
