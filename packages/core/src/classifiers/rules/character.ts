// A.3 Character and Character Flaws, a port of the native CharacterClassifierProcessor and
// CharacterFlawsClassifierProcessor (FR-014). Gendered.
//
// | Native                                                    | Here                         |
// |-----------------------------------------------------------|------------------------------|
// | FaceClassifierProcessor: sort, filter { score >= 0.01 }    | sortDescending, geDouble     |
// | filter { score >= 0.04 } (Double literal)                  | geDouble(score, 0.04)        |
// | map { score }.sum() (Float); score / totalScore (Float)     | floatSum, Math.fround        |
// | ClassifierText.get(label, genderClassifier)                | displayName with ctx.form    |
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { displayName, floatSum, geDouble, orFallback, percent, sortDescending } from './common.ts';

/** Both Character models; `classifierId` picks the FR-023 line (both "Unknown"). */
export function characterLines(vector: ScoreVector, ctx: DisplayContext, classifierId: 'character' | 'character-flaws' = 'character'): ResultLines {
  const kept = sortDescending(vector)
    .filter((e) => geDouble(e.score, 0.01))
    .filter((e) => geDouble(e.score, 0.04));
  const total = floatSum(kept);
  if (kept.length === 0 || total === 0) return orFallback([], classifierId, ctx);
  return kept.map((e) => `${displayName(null, e.label, ctx)} (${percent(Math.fround(e.score / total), ctx)})`);
}
