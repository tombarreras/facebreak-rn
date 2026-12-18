// A.1 Ancestry, a port of the native AncestryClassifierProcessor.extractAncestryClassifications (FR-012).
//
// | Native                                             | Here                               |
// |----------------------------------------------------|------------------------------------|
// | outputs sorted by FaceClassifierProcessor (stable)  | sortDescending                     |
// | filter { score >= 0.0625 } (Double literal)         | geDouble(score, 0.0625)            |
// | map { score }.sum() (Float)                         | floatSum                           |
// | output.score / totalScore (Float / Float)           | Math.fround(score / total)         |
// | ClassifierText.get(label)                           | displayName                        |
// | no region kept: no lines (D6)                       | result.classification_unknown       |
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { displayName, floatSum, geDouble, orFallback, percent, sortDescending } from './common.ts';

export function ancestryLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const kept = sortDescending(vector).filter((e) => geDouble(e.score, 0.0625));
  const total = floatSum(kept);
  if (kept.length === 0 || total === 0) return orFallback([], 'ancestry', ctx);
  return kept.map((e) => `${displayName('AncestryModel9', e.label, ctx)} (${percent(Math.fround(e.score / total), ctx)})`);
}
