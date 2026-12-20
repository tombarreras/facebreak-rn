// Number formatting and parsing per locale from the pinned CLDR table, without Intl (008 research §6,
// A-10, A-11; FR-013, FR-035). Digits follow each locale's CLDR default numbering system everywhere:
// results, share images, accessibility text and settings values.
import type { NumberData } from './cldr-data.ts';
import { NUMBER_DATA } from './cldr-data.ts';

/** The CLDR number data of a locale tag (its language's, then English, when the tag has none). */
export function numberDataOf(locale: string): NumberData {
  const data = NUMBER_DATA[locale] ?? NUMBER_DATA[locale.split('-')[0] ?? ''] ?? NUMBER_DATA.en;
  if (!data) throw new Error('cldr-data.ts has no English number data');
  return data;
}

/** Latin digits 0-9 in `text` replaced by the locale's digits. */
export function localizeDigits(text: string, locale: string): string {
  const digits = [...numberDataOf(locale).digits];
  if (digits[0] === '0') return text;
  return text.replace(/[0-9]/g, (d) => digits[Number(d)] ?? d);
}

/** The decimal separator of the locale's default numbering system (`٫` in ar-EG, `,` in de). */
export function decimalSymbol(locale: string): string {
  return numberDataOf(locale).decimal;
}

interface Grouping {
  readonly primary: number;
  readonly secondary: number;
}

/** Grouping sizes of a CLDR pattern: `#,##0` → 3/3, `#,##,##0` → 3/2, `0` → none (0). */
export function groupingOf(pattern: string): Grouping {
  const positive = pattern.split(';')[0] ?? pattern;
  const integer = (/[#0,]+/.exec(positive)?.[0] ?? '').split('.')[0] ?? '';
  const groups = integer.split(',');
  if (groups.length < 2) return { primary: 0, secondary: 0 };
  const primary = groups[groups.length - 1]?.length ?? 0;
  const secondary = groups.length > 2 ? (groups[groups.length - 2]?.length ?? primary) : primary;
  return { primary, secondary };
}

function groupInteger(integer: string, grouping: Grouping, minimumGroupingDigits: number, separator: string): string {
  if (grouping.primary === 0 || integer.length < grouping.primary + minimumGroupingDigits) return integer;
  const parts: string[] = [integer.slice(-grouping.primary)];
  let rest = integer.slice(0, -grouping.primary);
  while (rest.length > grouping.secondary) {
    parts.unshift(rest.slice(-grouping.secondary));
    rest = rest.slice(0, -grouping.secondary);
  }
  if (rest !== '') parts.unshift(rest);
  return parts.join(separator);
}

/** `|value|` with at most `maxFractionDigits` fraction digits, trailing zeros dropped, as Latin digits. */
function plainDigits(value: number, maxFractionDigits: number): { integer: string; fraction: string } {
  const fixed = Math.abs(value).toFixed(maxFractionDigits);
  const [integer = '0', fraction = ''] = fixed.split('.');
  return { integer, fraction: fraction.replace(/0+$/, '') };
}

/**
 * The number in the locale's CLDR decimal format: grouping (`#,##0`, `#,##,##0`, minimum grouping
 * digits), the locale's decimal and minus signs and digits. Fraction digits appear only when the
 * value has them, up to `maxFractionDigits` (default 3, CLDR's `#,##0.###`).
 */
export function formatNumber(n: number, locale: string, options?: { readonly maxFractionDigits?: number }): string {
  if (!Number.isFinite(n)) throw new RangeError(`formatNumber: ${n} is not a finite number`);
  const data = numberDataOf(locale);
  const { integer, fraction } = plainDigits(n, options?.maxFractionDigits ?? 3);
  const grouped = groupInteger(integer, groupingOf(data.decimalPattern), data.minimumGroupingDigits, data.group);
  const body = localizeDigits(fraction === '' ? grouped : `${grouped}${'\u0000'}${fraction}`, locale).replace('\u0000', data.decimal);
  const negative = n < 0 && (integer !== '0' || fraction !== '');
  return negative ? `${data.minusSign}${body}` : body;
}

/**
 * A whole number in the locale's percent pattern (prefix, suffix and spacing exactly as CLDR has them,
 * `%` → the locale's percent sign) and digits. No grouping: percentages are 0-100 in the app and 003
 * pinned `1234%` for out-of-range values.
 */
export function applyPercentPattern(whole: number, locale: string): string {
  const data = numberDataOf(locale);
  const positive = data.percentPattern.split(';')[0] ?? data.percentPattern;
  const match = /^([^#0,.]*)([#0,.]+)(.*)$/.exec(positive);
  if (!match) throw new Error(`cannot read percent pattern "${data.percentPattern}"`);
  const [, prefix = '', , suffix = ''] = match;
  const symbols = (part: string): string => part.replace(/%/g, data.percentSign).replace(/'/g, '');
  const text = `${symbols(prefix)}${localizeDigits(String(Math.abs(whole)), locale)}${symbols(suffix)}`;
  return whole < 0 ? `${data.minusSign}${text}` : text;
}

const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

/** Arabic-Indic and Extended Arabic-Indic digits → Latin digits. */
export function latinDigits(text: string): string {
  return text.replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660)).replace(EXTENDED_ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * A plain decimal number typed by the user (A-11): Latin, Arabic-Indic (U+0660–0669) and Extended
 * Arabic-Indic (U+06F0–06F9) digits; `.` or the locale's decimal symbol (`٫`, `,`) as separator; no
 * sign, grouping or exponent. Returns null for anything else.
 */
export function parseLocalizedNumber(text: string, locale: string): number | null {
  const normalized = normalizeNumberText(text, locale);
  if (normalized === null) return null;
  return Number(normalized);
}

/** The typed text as canonical `123` / `123.45` (Latin digits, `.`), or null when it is not a plain number. */
export function normalizeNumberText(text: string, locale: string): string | null {
  const trimmed = latinDigits(text.trim());
  const separators = new Set(['.', decimalSymbol(locale)]);
  let out = '';
  let seenSeparator = false;
  for (const c of trimmed) {
    if (c >= '0' && c <= '9') out += c;
    else if (separators.has(c) && !seenSeparator && out !== '') {
      seenSeparator = true;
      out += '.';
    } else return null;
  }
  if (out === '' || out.endsWith('.')) return null;
  return out;
}
