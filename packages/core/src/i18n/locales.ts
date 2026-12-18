// Message tables per locale, the Messages of a locale and the gendered locales (contracts/strings.md
// § Tables; FR-037). 003 ships en and es; production stays English until 008 (research A-5).
import { EN_MESSAGES } from './en.ts';
import { ES_RESULTS } from './es-results.ts';
import type { AppLocale, Messages, MessageTable } from './messages.ts';
import { createMessages, MESSAGE_KEYS } from './messages.ts';

/** Spanish: the imported result.* and classifier.* strings only; the rest falls back to English. */
export const ES_MESSAGES: Partial<MessageTable> = ES_RESULTS;

export const MESSAGE_TABLES: Readonly<Record<AppLocale, Partial<MessageTable>>> = { en: EN_MESSAGES, es: ES_MESSAGES };

/** The Messages of a locale, with English for keys the locale lacks. */
export function messagesFor(locale: AppLocale): Messages {
  return createMessages(MESSAGE_TABLES[locale], EN_MESSAGES);
}

/**
 * True when some feminine result string differs from its masculine pair in the table, with English
 * filling the gaps (FR-037: computed from the strings, not a hard-coded list).
 */
export function isGenderedTable(table: Partial<MessageTable>, fallback: Partial<MessageTable> = EN_MESSAGES): boolean {
  const messages = createMessages(table, fallback);
  return MESSAGE_KEYS.some((key) => {
    if (!key.startsWith('result.') || !key.endsWith('_masculine')) return false;
    const feminine = key.replace(/_masculine$/, '_feminine') as typeof key;
    return messages(feminine) !== messages(key);
  });
}

/** Whether GenderModel2 runs for wording and the feminine form can be chosen in this locale (FR-026, FR-037). */
export function isGenderedLocale(locale: AppLocale): boolean {
  return isGenderedTable(MESSAGE_TABLES[locale]);
}
