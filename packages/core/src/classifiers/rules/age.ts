// A.2 Age, an expression-level port of the native AgeClassifierProcessor (FR-013).
//
// | Native (AgeClassifierProcessor.kt)                  | Here                                   |
// |-----------------------------------------------------|----------------------------------------|
// | outputs sorted by FaceClassifierProcessor (stable)   | sortDescending(vector)                 |
// | likelyAge = first label, "Infant" → 0                | ageOf(sorted[0])                       |
// | var totalProbability = 0.0f; += score (Float)        | Math.fround(total + score)             |
// | if (totalProbability > threshold) with 0.33f (Float) | gtFloat(total, 0.33)                   |
// | minAge starts 100, maxAge 0                          | same                                   |
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { gtFloat, orFallback, resultKey, sortDescending } from './common.ts';

function ageOf(label: string): number {
  if (label === 'Infant') return 0;
  const age = Number.parseInt(label, 10);
  return Number.isFinite(age) ? age : 0;
}

/** The Age result lines (A.2). An empty vector gives the FR-023 line. */
export function ageLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const sorted = sortDescending(vector);
  const first = sorted[0];
  if (!first) return orFallback([], 'age', ctx);
  const likely = ageOf(first.label);
  let minAge = 100;
  let maxAge = 0;
  let total = Math.fround(0);
  for (const entry of sorted) {
    total = Math.fround(total + entry.score);
    const age = ageOf(entry.label);
    if (minAge > age) minAge = age;
    if (maxAge < age) maxAge = age;
    if (gtFloat(total, 0.33)) break;
  }
  const apparent = ctx.messages(resultKey('apparent_age'));
  if (minAge === maxAge) return [`${apparent} ${likely}`];
  return [`${apparent} ${likely} ${ctx.messages(resultKey('years'))} (${minAge} ${ctx.messages(resultKey('to'))} ${maxAge})`];
}
