// Comparing the rewrite's lines with the native formatter's (003 FR-022, FR-024; contracts/
// display-goldens.md § Comparison). Exactly two named exceptions transform the native lines; nothing
// else does.
import type { DisplayContext } from '../classifiers/rules/common.ts';
import { fallbackLine, resultKey } from '../classifiers/rules/common.ts';
import type { DisplayGoldenCase } from './display-schema.ts';

export type DisplayException = 'D5-face-shape-slightly-space' | 'D6-empty-or-non-finite';
export const DISPLAY_EXCEPTIONS: readonly DisplayException[] = ['D5-face-shape-slightly-space', 'D6-empty-or-non-finite'];

const NON_FINITE = ['NaN', '∞', '�'];

/** The lines the rewrite must produce for a case, from the native lines and the two exceptions. */
export function expectedLines(c: Pick<DisplayGoldenCase, 'classifier'>, nativeLines: readonly string[], ctx: DisplayContext): { lines: string[]; applied: DisplayException[] } {
  // D6: native gave nothing or a non-finite number; the rewrite shows the FR-023 line alone.
  if (nativeLines.length === 0 || nativeLines.some((line) => NON_FINITE.some((bad) => line.includes(bad)))) {
    return { lines: [fallbackLine(c.classifier, ctx)], applied: ['D6-empty-or-non-finite'] };
  }
  const applied: DisplayException[] = [];
  let lines = [...nativeLines];
  if (c.classifier === 'face-shape') {
    // D5: native's "Slightly:" line lacks the space before its final bracket.
    const prefix = `${ctx.messages(resultKey('faceshape_slightly'))}:`;
    lines = lines.map((line) => {
      const bracket = line.lastIndexOf('(');
      if (!line.startsWith(prefix) || bracket <= 0 || line[bracket - 1] === ' ') return line;
      if (!applied.includes('D5-face-shape-slightly-space')) applied.push('D5-face-shape-slightly-space');
      return `${line.slice(0, bracket)} ${line.slice(bracket)}`;
    });
  }
  return { lines, applied };
}

export type DisplayComparison = { equal: true } | { equal: false; index: number; expected: string | undefined; actual: string | undefined };

/** The first differing line, counting a missing line (length difference) as a difference. */
export function compareDisplay(expected: readonly string[], actual: readonly string[]): DisplayComparison {
  const length = Math.max(expected.length, actual.length);
  for (let index = 0; index < length; index++) {
    if (expected[index] !== actual[index]) return { equal: false, index, expected: expected[index], actual: actual[index] };
  }
  return { equal: true };
}

const show = (line: string | undefined) => (line === undefined ? '(no line)' : JSON.stringify(line));

/** The contract's failure message for one case. */
export function formatMismatch(c: DisplayGoldenCase, difference: Extract<DisplayComparison, { equal: false }>): string {
  const vectors = Object.entries(c.vectors)
    .map(([model, vector]) => `${model} ${(vector ?? []).filter(([, score]) => score !== 0).map(([label, score]) => `${label}=${score}`).join(' ') || '(all zero)'}`)
    .join('; ');
  return [
    `display golden mismatch: classifier=${c.classifier} case=${c.id} locale=${c.locale} form=${c.form}`,
    `  vectors: ${vectors}`,
    `  line ${difference.index}: expected ${show(difference.expected)} got ${show(difference.actual)}`,
  ].join('\n');
}
