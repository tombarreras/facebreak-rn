// Whole-number percentages as the native app formats them (FR-009; research §3; contracts/strings.md
// § Percent formatting). Native passes a float32 (widened to double) to NumberFormat.getPercentInstance(),
// which rounds half-to-even. This port works on the shortest round-trip decimal of the double,
// shifts it two places exactly and rounds half-to-even on the digits, without Intl, so Node and
// Hermes on both platforms give the same text. For a widened float32, value × 100 is exact in
// binary as well, so this equals the JVM's binary multiply-then-round (research §3 risk).
import type { AppLocale } from './messages.ts';

/** The locale's percent pattern; `{n}` is the rounded whole number (CLDR, es with a no-break space). */
const PERCENT_PATTERNS: Readonly<Record<AppLocale, string>> = {
  en: '{n}%',
  es: '{n} %',
};

/** The integer nearest to `value` × 100, ties to even, computed on the shortest decimal digits. */
export function roundPercentHalfEven(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError(`formatPercent: ${value} is not a finite number`);
  if (value === 0) return 0;
  const negative = value < 0;
  // toExponential() with no argument gives as many digits as needed to identify the double uniquely.
  const match = /^(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(Math.abs(value).toExponential());
  if (!match) throw new Error(`formatPercent: cannot read ${value}`);
  const digits = (match[1] ?? '') + (match[2] ?? '');
  // value = 0.d1d2d3... × 10^(exponent + 1); × 100 adds 2.
  const pointAt = Number(match[3]) + 1 + 2;
  let integerDigits: string;
  let rest: string;
  if (pointAt <= 0) {
    integerDigits = '0';
    rest = '0'.repeat(-pointAt) + digits;
  } else if (pointAt >= digits.length) {
    integerDigits = digits + '0'.repeat(pointAt - digits.length);
    rest = '';
  } else {
    integerDigits = digits.slice(0, pointAt);
    rest = digits.slice(pointAt);
  }
  let whole = Number(integerDigits);
  const first = rest.charAt(0);
  if (first !== '' && first >= '5') {
    const exactlyHalf = first === '5' && /^0*$/.test(rest.slice(1));
    if (!exactlyHalf || whole % 2 === 1) whole += 1;
  }
  return negative ? -whole : whole;
}

/** "12%" (en), "12 %" (es, U+00A0 before %). Throws on NaN or ±Infinity. */
export function formatPercent(value: number, locale: AppLocale): string {
  return PERCENT_PATTERNS[locale].replace('{n}', String(roundPercentHalfEven(value)));
}
