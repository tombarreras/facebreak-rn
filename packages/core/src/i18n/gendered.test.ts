// Gendered strings in every shipped locale (008 US6 AC1, AC2; FR-020, FR-021; T111): the feminine set
// is used only where the locale's strings differ by gender, and the gendered list is computed from
// the tables, not kept by hand.
import { describe, expect, it } from '@jest/globals';

import { genderedPairs, isGenderedTable } from './gendered.ts';
import { isGenderedLocale, LOCALES, messagesFor, MESSAGE_TABLES, SHIPPED_LOCALE_TAGS } from './locales.ts';
import type { LocaleTag } from './locales.ts';

const pairs = genderedPairs();

/** The table chain of a tag: own table, then the parent's (English last, by default). */
const chainOf = (tag: LocaleTag) => {
  const parent = LOCALES[tag].parent;
  return parent ? [MESSAGE_TABLES[tag], MESSAGE_TABLES[parent]] : [MESSAGE_TABLES[tag]];
};

describe('gendered locales (FR-020, FR-021)', () => {
  it('has the 45 result pairs', () => {
    expect(pairs).toHaveLength(45);
  });

  it.each([...SHIPPED_LOCALE_TAGS])('%s: genderedForms matches its strings and the feminine lookup follows it', (tag) => {
    const [own, ...fallbacks] = chainOf(tag);
    const computed = isGenderedTable(own ?? {}, ...fallbacks, MESSAGE_TABLES.en);
    expect(LOCALES[tag].genderedForms).toBe(computed);
    expect(isGenderedLocale(tag)).toBe(computed);
    const messages = messagesFor(tag);
    const differing = pairs.filter(([masculine, feminine]) => messages(feminine) !== messages(masculine));
    if (computed) {
      expect(differing.length).toBeGreaterThan(0);
      // The feminine lookup returns the locale's own feminine value wherever it has one.
      for (const [, feminine] of differing) {
        const value = own?.[feminine];
        if (value !== undefined) expect(messages(feminine)).toBe(value);
      }
    } else {
      expect(differing).toEqual([]);
    }
  });

  it('en, sv and th have no gendered forms, so either set gives the same text (US6 AC2)', () => {
    for (const tag of ['en', 'sv', 'th'] as const) expect(isGenderedLocale(tag)).toBe(false);
  });

  it('the gendered list is 37 native folders plus zh-Hans when its conversion keeps a difference', () => {
    const gendered = SHIPPED_LOCALE_TAGS.filter((t) => LOCALES[t].genderedForms);
    const withFolder = gendered.filter((t) => LOCALES[t].nativeFolder !== null);
    expect(withFolder).toHaveLength(37);
    const zhHansDiffers = isGenderedTable(MESSAGE_TABLES['zh-Hans']);
    expect(gendered.length).toBe(37 + (zhHansDiffers ? 1 : 0));
  });
});
