// A.4 Emotions and Gender, a port of the native FaceClassifierProcessor.extractClassifications
// (FR-015). Gendered.
//
// | Native                                                       | Here                        |
// |--------------------------------------------------------------|-----------------------------|
// | Emotions: sortByDescending, take(2) before averaging          | sortDescending, slice(0, 2) |
// | Gender: sortByDescending                                      | sortDescending              |
// | outputs.map { score }.sum() (Float)                           | floatSum                    |
// | score.div(totalScore) (Float)                                 | Math.fround(score / total)  |
// | get(label, genderClassifier)                                  | displayName with ctx.form   |
// | zero sum: "NaN" lines (D6)                                    | result.classification_unknown|
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { displayName, floatSum, orFallback, percent, sortDescending } from './common.ts';

function rescaledLines(entries: ScoreVector, ctx: DisplayContext, classifierId: string): ResultLines {
  const total = floatSum(entries);
  if (entries.length === 0 || total === 0) return orFallback([], classifierId, ctx);
  return entries.map((e) => `${displayName(null, e.label, ctx)} (${percent(Math.fround(e.score / total), ctx)})`);
}

/** The top two emotions rescaled over their sum (the live input is already trimmed to two). */
export function emotionsLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  return rescaledLines(sortDescending(vector).slice(0, 2), ctx, 'emotions');
}

/** Both gender labels rescaled over their sum. */
export function genderLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  return rescaledLines(sortDescending(vector), ctx, 'gender');
}
