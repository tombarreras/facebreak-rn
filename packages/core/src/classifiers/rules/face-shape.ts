// A.6 Face Shape, a port of the native FaceShapeClassifierProcessor (FR-017). The only text change
// is D5: a space before the bracket of the "Slightly:" line.
//
// | Native                                                          | Here                                   |
// |-----------------------------------------------------------------|----------------------------------------|
// | outputs sorted by FaceClassifierProcessor (stable)               | sortDescending                         |
// | adjustment[label]!! * score (Float * Float)                      | Math.fround(Math.fround(w) * score)    |
// | scaleFactor += adjustedValue (Float)                             | Math.fround(sum + value)               |
// | score.div(scaleFactor) (Float)                                   | Math.fround(value / scaleFactor)       |
// | sortByDescending (stable) after adjusting                        | sortDescending                         |
// | score >= 0.4, 0.3, 0.2, 0.14, 0.07 (Double literals)             | plain double comparisons               |
// | last().score.minus(score) (Float) < 0.03 (Double)                | Math.fround(a - b) < 0.03              |
// | percentFormat.format(score)                                      | percent                                |
// | all-zero vector: no lines (D6)                                   | result.classification_unknown          |
import type { DisplayContext, ResultLines, ScoreEntry, ScoreVector } from './common.ts';
import { displayName, orFallback, percent, resultKey, sortDescending } from './common.ts';

/** Native Float weights (A.6 step 1). */
export const FACE_SHAPE_WEIGHTS: Readonly<Record<string, number>> = {
  Diamond: 0.65,
  Square: 0.9,
  Heart: 0.95,
  Oval: 0.95,
  Oblong: 1.0,
  Pear: 1.15,
  Round: 1.0,
};

export type FaceShapeGroup = 'VeryStrong' | 'Strong' | 'Regular' | 'Slight' | 'Unlike' | 'VeryUnlike';

const PROMOTION_ORDER: readonly FaceShapeGroup[] = ['Strong', 'Regular', 'Slight', 'Unlike', 'VeryUnlike'];

const NEXT_UP: Readonly<Record<FaceShapeGroup, FaceShapeGroup>> = {
  VeryUnlike: 'Unlike',
  Unlike: 'Slight',
  Slight: 'Regular',
  Regular: 'Strong',
  Strong: 'VeryStrong',
  VeryStrong: 'VeryStrong',
};

/** The weighted, rescaled, re-sorted scores (A.6 step 1), or null when the weighted sum is zero. */
export function weightedFaceShapes(vector: ScoreVector): ScoreEntry[] | null {
  let scaleFactor = Math.fround(0);
  const interim: ScoreEntry[] = [];
  for (const entry of sortDescending(vector)) {
    const weight = FACE_SHAPE_WEIGHTS[entry.label];
    if (weight === undefined) continue;
    const adjusted = Math.fround(Math.fround(weight) * entry.score);
    interim.push({ label: entry.label, score: adjusted });
    scaleFactor = Math.fround(scaleFactor + adjusted);
  }
  if (scaleFactor === 0 || interim.length === 0) return null;
  return sortDescending(interim.map((e) => ({ label: e.label, score: Math.fround(e.score / scaleFactor) })));
}

/** Groups by weighted score, then one promotion pass (A.6 steps 2 and 3). */
export function faceShapeGroups(weighted: readonly ScoreEntry[]): Record<FaceShapeGroup, ScoreEntry[]> {
  const split: Record<FaceShapeGroup, ScoreEntry[]> = {
    VeryStrong: weighted.filter((e) => e.score >= 0.4),
    Strong: weighted.filter((e) => e.score >= 0.3 && e.score < 0.4),
    Regular: weighted.filter((e) => e.score >= 0.2 && e.score < 0.3),
    Slight: weighted.filter((e) => e.score >= 0.14 && e.score < 0.2),
    Unlike: weighted.filter((e) => e.score >= 0.07 && e.score < 0.14),
    VeryUnlike: weighted.filter((e) => e.score < 0.07),
  };
  const groups: Record<FaceShapeGroup, ScoreEntry[]> = { VeryStrong: [...split.VeryStrong], Strong: [], Regular: [], Slight: [], Unlike: [], VeryUnlike: [] };
  for (const strength of PROMOTION_ORDER) {
    for (const entry of split[strength]) {
      const target = groups[NEXT_UP[strength]];
      const lowest = target.at(-1);
      const assigned = lowest !== undefined && Math.fround(lowest.score - entry.score) < 0.03 ? NEXT_UP[strength] : strength;
      groups[assigned].push(entry);
    }
  }
  return groups;
}

export function faceShapeLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const weighted = weightedFaceShapes(vector);
  if (!weighted) return orFallback([], 'face-shape', ctx);
  const groups = faceShapeGroups(weighted);
  const name = (label: string): string => displayName('FaceShapeModel1000d', label, ctx);
  const names = (entries: readonly ScoreEntry[]): string => entries.map((e) => name(e.label)).join(', ');
  const shares = (entries: readonly ScoreEntry[]): string => entries.map((e) => percent(e.score, ctx)).join('/');

  const lines: string[] = [];
  for (const e of groups.VeryStrong) lines.push(`${name(`Very Strong ${e.label}`)} (${percent(e.score, ctx)})`);
  for (const e of groups.Strong) lines.push(`${name(`Strong ${e.label}`)} (${percent(e.score, ctx)})`);
  for (const e of groups.Regular) lines.push(`${name(e.label)} (${percent(e.score, ctx)})`);
  const allWeak = lines.length === 0;
  if (allWeak) for (const e of groups.Slight) lines.push(`${name(e.label)} (${percent(e.score, ctx)})`);
  if (!allWeak && groups.Slight.length > 0) {
    // D5: native has no space before "(" here.
    lines.push(`${ctx.messages(resultKey('faceshape_slightly'))}: ${names(groups.Slight)} (${shares(groups.Slight)})`);
  }
  if (groups.Unlike.length > 0 || groups.VeryUnlike.length > 0) lines.push('');
  if (groups.Unlike.length > 0) lines.push(`${ctx.messages(resultKey('faceshape_unlike'))}: ${names(groups.Unlike)} (${shares(groups.Unlike)})`);
  if (groups.VeryUnlike.length > 0) lines.push(`${ctx.messages(resultKey('faceshape_very_unlike'))}: ${names(groups.VeryUnlike)} (${shares(groups.VeryUnlike)})`);
  return orFallback(lines, 'face-shape', ctx);
}
