// A.5 Eye Color, a port of the native EyeColorClassifierProcessor (FR-016).
//
// | Native                                                            | Here                          |
// |-------------------------------------------------------------------|-------------------------------|
// | outputs[0] is "Closed Eyes" && score > 0.5 (Double)                | gtDouble(score, 0.5)          |
// | eyesOpenProbability = filterNot(Closed).map{score}.sum() (Float)   | floatSum(open)                |
// | var totalProbabilities = 0.0 (Double); += score                    | double sum (plain JS +)       |
// | totalProbabilities / eyesOpenProbability >= 0.85 || count >= 4     | same, in double               |
// | (it / totalProbabilities).toFloat()                                | Math.fround(score / total)    |
// | ClassifierText.get("Pure X Eyes"), get("Trace X Eyes")            | displayName                   |
// | percentFormat.format(1.0) for one colour                           | percent(1)                    |
// | zero open sum: "NaN" lines (D6)                                    | "No eyes detected"            |
import type { DisplayContext, ResultLines, ScoreVector } from './common.ts';
import { displayName, floatSum, gtDouble, orFallback, percent, sortDescending } from './common.ts';

const CLOSED = 'Closed Eyes';

export function eyeColorLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const sorted = sortDescending(vector);
  const top = sorted[0];
  const name = (label: string): string => displayName('EyeColorModel3', label, ctx);
  if (top && top.label === CLOSED && gtDouble(top.score, 0.5)) return [name(CLOSED)];

  const open = sorted.filter((e) => e.label !== CLOSED);
  const eyesOpenProbability = floatSum(open);
  if (open.length === 0 || eyesOpenProbability === 0) return orFallback([], 'eye-color', ctx);
  const taken: number[] = [];
  let total = 0;
  for (const entry of open) {
    taken.push(entry.score);
    total += entry.score;
    if (total / eyesOpenProbability >= 0.85 || taken.length >= 4) break;
  }
  const shares = taken.map((s) => Math.fround(s / total));
  const first = open[0];
  const second = open[1];
  if (!first) return orFallback([], 'eye-color', ctx);
  if (shares.length === 1 || !second) return [`${name(`Pure ${first.label}`)} (${percent(1, ctx)})`];

  const lines: string[] = [];
  const brownBlue = (first.label === 'Brown Eyes' && second.label === 'Blue Eyes') || (first.label === 'Blue Eyes' && second.label === 'Brown Eyes');
  if (brownBlue) {
    lines.push(`${name(first.label)} (${percent(shares[0] ?? 0, ctx)})`);
    lines.push(`${name(`Trace ${second.label}`)} (${percent(shares[1] ?? 0, ctx)})`);
  } else {
    lines.push(`${name(first.label)}-${name(second.label)} (${percent(shares[0] ?? 0, ctx)}/${percent(shares[1] ?? 0, ctx)})`);
  }
  for (let i = 2; i < shares.length; i++) {
    const entry = open[i];
    if (entry) lines.push(`${name(`Trace ${entry.label}`)} (${percent(shares[i] ?? 0, ctx)})`);
  }
  return lines;
}
