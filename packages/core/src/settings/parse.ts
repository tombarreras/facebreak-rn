// Number entry for the two numeric settings (FR-010, FR-015, FR-017; research A-4, A-9). The text is
// trimmed; "." or the locale's decimal separator is accepted; signs, exponents, grouping separators
// and more decimal digits than the setting allows are refused, never rounded; then the inclusive
// range is checked.
import type { NumberSettingName } from './definitions.ts';
import { SETTING_DEFINITIONS } from './definitions.ts';

export type NumberParseFailure = 'empty' | 'notNumber' | 'outOfRange' | 'tooManyDecimals';
export type NumberParse = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly reason: NumberParseFailure };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseNumberSetting(name: NumberSettingName, text: string, decimalSeparator: string): NumberParse {
  const definition = SETTING_DEFINITIONS[name];
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, reason: 'empty' };
  const separators = new Set(['.', decimalSeparator].filter((s) => s.length > 0));
  const separatorPattern = [...separators].map(escapeRegExp).join('|');
  const match = new RegExp(`^([0-9]+)(?:(?:${separatorPattern})([0-9]+))?$`).exec(trimmed);
  if (!match) return { ok: false, reason: 'notNumber' };
  const whole = match[1] ?? '';
  const fraction = match[2] ?? '';
  if (fraction.length > definition.decimals) return { ok: false, reason: 'tooManyDecimals' };
  const value = Number(fraction === '' ? whole : `${whole}.${fraction}`);
  if (!Number.isFinite(value) || value < definition.min || value > definition.max) return { ok: false, reason: 'outOfRange' };
  return { ok: true, value };
}

/** The value as the number dialog shows it: canonical digits with the locale's separator. */
export function formatNumberSetting(value: number, decimalSeparator: string): string {
  return String(value).replace('.', decimalSeparator);
}
