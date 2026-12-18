// A.8 Hair Style, a port of the native HairStyleClassifierProcessor (FR-019).
//
// | Native                                                          | Here                              |
// |-----------------------------------------------------------------|-----------------------------------|
// | FaceClassifierProcessor: sort, filter { score >= 0.05 } (Double) | sortDescending, geDouble          |
// | totalProbability += score (Float); score / total (Float)         | floatSum, Math.fround             |
// | label "Bald" → "Hairless" before the lookups                     | same                              |
// | max(outputs.filter { score >= 0.1 }.count(), 1) (pre-rescale)     | same                              |
// | getTwoHairStylesDescription: compound or two lines               | COMPOUNDS (A.8.1)                 |
// | "", R.string.haircolor_hint_of, the hints                         | same                              |
// | nothing kept: no lines (D6)                                       | result.classification_unknown     |
import type { DisplayContext, ResultLines, ScoreEntry, ScoreVector } from './common.ts';
import { displayName, floatSum, geDouble, orFallback, percent, resultKey, sortDescending } from './common.ts';
import { COMPOUNDS } from './hair-style-compounds.ts';

function single(entry: ScoreEntry, ctx: DisplayContext): string {
  return `${displayName('HairStyleModel4', entry.label, ctx)} (${percent(entry.score, ctx)})`;
}

function two(first: ScoreEntry, second: ScoreEntry, ctx: DisplayContext): string[] {
  const key = COMPOUNDS.get(first.label)?.get(second.label);
  if (key === undefined) return [single(first, ctx), single(second, ctx)];
  const name = (label: string): string => displayName('HairStyleModel4', label, ctx);
  return [`${ctx.messages(resultKey(key))} (${percent(first.score, ctx)} ${name(first.label)} / ${percent(second.score, ctx)} ${name(second.label)})`];
}

function describe(styles: readonly ScoreEntry[], ctx: DisplayContext): string[] {
  const [first, second] = styles;
  if (!first) return [];
  if (!second) return [single(first, ctx)];
  return [...two(first, second, ctx), ...styles.slice(2).map((s) => single(s, ctx))];
}

export function hairStyleLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const kept = sortDescending(vector).filter((e) => geDouble(e.score, 0.05));
  const total = floatSum(kept);
  if (kept.length === 0 || total === 0) return orFallback([], 'hair-style', ctx);
  const adjusted = kept.map((e) => ({ label: e.label === 'Bald' ? 'Hairless' : e.label, score: Math.fround(e.score / total) }));
  const mainCount = Math.max(kept.filter((e) => geDouble(e.score, 0.1)).length, 1);
  const lines = describe(adjusted.slice(0, mainCount), ctx);
  const hints = adjusted.slice(mainCount);
  if (hints.length > 0) lines.push('', ctx.messages(resultKey('haircolor_hint_of')), ...describe(hints, ctx));
  return orFallback(lines, 'hair-style', ctx);
}
