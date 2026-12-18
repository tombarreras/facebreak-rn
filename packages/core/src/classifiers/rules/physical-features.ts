// A.9 Physical Features, a port of the native PhysicalFeatureClassifierProcessor (FR-020). Four
// models on one crop; percentages are the unrescaled scores.
//
// | Native                                                                 | Here                       |
// |------------------------------------------------------------------------|----------------------------|
// | headwear: sort, label != "Clear", score >= 0.2 (Double)                 | geDouble(score, 0.2)       |
// | eyebrows: not Clear/Medium/No Eyebrows, score >= 0.35, take(1)          | same                       |
// | jaw: label != "Clear", score >= 0.08                                    | geDouble(score, 0.08)      |
// | face: label != "Clear", score >= 0.25                                   | geDouble(score, 0.25)      |
// | addAll in that order, then sortByDescending (stable)                    | sortDescending             |
// | ClassifierText.get(label) (percentFormat.format(score))                 | displayName, percent       |
// | nothing kept: R.string.physicalfeature_no_physical_features_detected     | same                       |
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { displayName, geDouble, orFallback, percent, sortDescending } from './common.ts';

export interface PhysicalFeatureVectors {
  readonly headwear: ScoreVector;
  readonly eyebrows: ScoreVector;
  readonly jaw: ScoreVector;
  readonly face: ScoreVector;
}

export function physicalFeaturesLines(vectors: PhysicalFeatureVectors, ctx: DisplayContext): ResultLines {
  const headwear = sortDescending(vectors.headwear).filter((e) => e.label !== 'Clear' && geDouble(e.score, 0.2));
  const eyebrows = sortDescending(vectors.eyebrows)
    .filter((e) => e.label !== 'Clear' && e.label !== 'Medium Eyebrows' && e.label !== 'No Eyebrows' && geDouble(e.score, 0.35))
    .slice(0, 1);
  const jaw = sortDescending(vectors.jaw).filter((e) => e.label !== 'Clear' && geDouble(e.score, 0.08));
  const face = sortDescending(vectors.face).filter((e) => e.label !== 'Clear' && geDouble(e.score, 0.25));
  const lines = sortDescending([...headwear, ...eyebrows, ...jaw, ...face]).map((e) => `${displayName(null, e.label, ctx)} (${percent(e.score, ctx)})`);
  return orFallback(lines, 'physical-features', ctx);
}
