// Every shipped locale end to end (008 US1 AC2, Independent Test; FR-002, FR-009): a value for every
// key (own, parent or English), the generated table equal to the records' native values, and the
// percent format from CLDR's pattern.
import { describe, expect, it } from '@jest/globals';

import { EN_MESSAGES } from './en.ts';
import type { MessageKey } from './messages.ts';
import { LOCALES, localizationFor, MESSAGE_TABLES, SHIPPED_LOCALE_TAGS } from './locales.ts';
import { NUMBER_DATA } from './cldr-data.ts';
import { localizeDigits } from './number.ts';
import { formatPercent } from './percent.ts';

const KEYS = Object.keys(EN_MESSAGES) as MessageKey[];

/** 45 in the locale's CLDR percent pattern, built independently of applyPercentPattern. */
function expectedPercent(tag: string): string {
  const data = NUMBER_DATA[tag];
  if (data === undefined) throw new Error(`no CLDR data for ${tag}`);
  const pattern = data.percentPattern.split(';')[0] ?? '';
  return localizeDigits(pattern.replace(/[#,0.]+/, '45').replace('%', data.percentSign), tag);
}

describe('every shipped locale (008)', () => {
  it('ships the native folders, zh-Hans and English', () => {
    expect(SHIPPED_LOCALE_TAGS).toContain('en');
    expect(SHIPPED_LOCALE_TAGS).toContain('zh-Hans');
    expect(SHIPPED_LOCALE_TAGS).toHaveLength(52);
  });

  it.each([...SHIPPED_LOCALE_TAGS])('%s: a non-empty value for every key, its own where its table has one', (tag) => {
    const { messages, formatLocale, direction } = localizationFor(tag);
    expect(formatLocale).toBe(tag);
    expect(direction).toBe(LOCALES[tag].direction);
    const own: Readonly<Record<string, string | undefined>> = MESSAGE_TABLES[tag];
    for (const key of KEYS) {
      const value = messages(key);
      expect(value).not.toBe('');
      expect(value).not.toBe(key);
      const ownValue = own[key];
      if (ownValue !== undefined) expect(value).toBe(ownValue);
    }
  });

  it.each([...SHIPPED_LOCALE_TAGS])('%s: formatPercent(0.45) follows the CLDR pattern', (tag) => {
    expect(formatPercent(0.45, tag)).toBe(expectedPercent(tag));
  });
});
