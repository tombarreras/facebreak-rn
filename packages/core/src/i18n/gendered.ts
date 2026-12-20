// The gendered-locale rule (003 FR-037; 008 research §9, FR-020, FR-021): a locale has gendered
// forms when some feminine result string differs from its masculine pair in its table chain. The
// build computes it for every shipped locale (locale-data.ts `genderedForms`); the checks recompute it.
import { EN_MESSAGES } from './en.ts';
import type { MessageKey, MessageTable } from './messages.ts';
import { createMessages, MESSAGE_KEYS } from './messages.ts';

/** The `result.*_masculine` keys with their `_feminine` pair (45 pairs). */
export function genderedPairs(keys: readonly MessageKey[] = MESSAGE_KEYS): readonly (readonly [MessageKey, MessageKey])[] {
  const all = new Set<string>(keys);
  const pairs: [MessageKey, MessageKey][] = [];
  for (const key of keys) {
    if (!key.startsWith('result.') || !key.endsWith('_masculine')) continue;
    const feminine = key.replace(/_masculine$/, '_feminine');
    if (all.has(feminine)) pairs.push([key, feminine as MessageKey]);
  }
  return pairs;
}

/**
 * True when some feminine result string differs from its masculine pair in the table, with the
 * fallback chain (English by default) filling the gaps (FR-037: computed from the strings).
 */
export function isGenderedTable(table: Partial<MessageTable>, ...fallbacks: Partial<MessageTable>[]): boolean {
  const messages = createMessages([table, ...(fallbacks.length > 0 ? fallbacks : [EN_MESSAGES])]);
  return genderedPairs().some(([masculine, feminine]) => messages(feminine) !== messages(masculine));
}
