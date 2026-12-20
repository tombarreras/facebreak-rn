// Locale matching, message tables per locale and the resolved localization (008 research §5, §9;
// contracts/localization-core.md; FR-002, FR-008, FR-009, FR-021). Extends 003's en/es tables to
// every shipped locale: English (en.ts), the native folders and zh-Hans (generated tables/).
import { EN_MESSAGES } from './en.ts';
import { isGenderedTable } from './gendered.ts';
import type { LocaleDefinition, LocaleTag } from './locale-data.ts';
import { LOCALES, SHIPPED_LOCALE_TAGS } from './locale-data.ts';
import type { AppLocale, Messages, MessageTable } from './messages.ts';
import { createMessages } from './messages.ts';
import { TABLES } from './tables/index.ts';

export { genderedPairs, isGenderedTable } from './gendered.ts';
export type { LocaleDefinition, LocaleTag };
export { LOCALES, SHIPPED_LOCALE_TAGS };

/** Every shipped locale (003's AppLocale list, widened by 008). */
export const APP_LOCALES: readonly AppLocale[] = SHIPPED_LOCALE_TAGS;

/** Every shipped locale's runtime table; English is complete, the others partial (FR-009 fallback). */
export const MESSAGE_TABLES: Readonly<Record<LocaleTag, Partial<MessageTable>>> = TABLES;

export type Platform = 'ios' | 'android';
export type Direction = 'ltr' | 'rtl';

/** Everything the UI and the pipelines need for one language (data-model.md ResolvedLocalization). */
export interface Localization {
  /** The shipped tag, or a pseudo tag (`en-XA`, `ar-XB`) in test builds. */
  readonly tag: string;
  /** Numbers, percents and plurals follow this locale. */
  readonly formatLocale: LocaleTag;
  readonly direction: Direction;
  readonly messages: Messages;
  /** Feeds 003's pipeline option: GenderModel2 runs for wording and the feminine set can be chosen. */
  readonly genderedLocale: boolean;
}

const SHIPPED = new Set<string>(SHIPPED_LOCALE_TAGS);

export function isLocaleTag(tag: string): tag is LocaleTag {
  return SHIPPED.has(tag);
}

const LEGACY_LANGUAGES: Readonly<Record<string, string>> = { in: 'id', iw: 'he', no: 'nb', tl: 'fil', ji: 'yi' };
const HANS_REGIONS = new Set(['CN', 'SG', 'MY']);
const HANT_REGIONS = new Set(['TW', 'HK', 'MO']);

/**
 * A platform tag in canonical BCP-47 form: `_` → `-`, case (language lower, Script title, REGION
 * upper), legacy codes (`in`→`id`, `iw`→`he`, `no`→`nb`, `tl`→`fil`), Chinese script inferred from
 * the region; bare `zh` is Simplified on iOS and Traditional on Android (spec Edge Cases).
 */
export function normalizeTag(tag: string, platform: Platform): string {
  const parts = tag.trim().replace(/_/g, '-').split('-').filter((p) => p !== '');
  if (parts.length === 0) return '';
  const language = (parts[0] ?? '').toLowerCase();
  let script: string | undefined;
  let region: string | undefined;
  for (const part of parts.slice(1)) {
    if (/^[A-Za-z]{4}$/.test(part) && script === undefined && region === undefined) script = part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    else if ((/^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part)) && region === undefined) region = part.toUpperCase();
  }
  const lang = LEGACY_LANGUAGES[language] ?? language;
  if (lang === 'zh' && script === undefined) {
    if (region !== undefined && HANS_REGIONS.has(region)) script = 'Hans';
    else if (region !== undefined && HANT_REGIONS.has(region)) script = 'Hant';
    else if (region === undefined) script = platform === 'ios' ? 'Hans' : 'Hant';
  }
  return [lang, script, region].filter((p) => p !== undefined).join('-');
}

/** The shipped tag one preferred tag matches, or null: exact, then language + script (Chinese), then language. */
function matchOne(tag: string, platform: Platform): LocaleTag | null {
  const normalized = normalizeTag(tag, platform);
  if (normalized === '') return null;
  if (isLocaleTag(normalized)) return normalized;
  const [language = '', ...rest] = normalized.split('-');
  const script = rest.find((p) => /^[A-Z][a-z]{3}$/.test(p));
  const region = rest.find((p) => /^[A-Z]{2}$|^\d{3}$/.test(p));
  if (language === 'zh') {
    const chinese = `zh-${script ?? 'Hans'}`;
    return isLocaleTag(chinese) ? chinese : null;
  }
  if (region !== undefined && isLocaleTag(`${language}-${region}`)) return `${language}-${region}` as LocaleTag;
  return isLocaleTag(language) ? language : null;
}

/**
 * The app language (FR-008): the first entry of the OS preferred list (per-app language first) that
 * a shipped locale matches; English when none does.
 */
export function resolveLocale(preferred: readonly string[], platform: Platform): LocaleTag {
  for (const tag of preferred) {
    const match = matchOne(tag, platform);
    if (match !== null) return match;
  }
  return 'en';
}

/** The table chain of a shipped tag: its table, its parent's, English (FR-009). */
export function tableChain(tag: LocaleTag): Partial<MessageTable>[] {
  const chain: Partial<MessageTable>[] = [];
  let current: LocaleTag | null = tag;
  while (current !== null) {
    chain.push(MESSAGE_TABLES[current]);
    current = LOCALES[current].parent;
  }
  if (tag !== 'en') chain.push(EN_MESSAGES);
  return chain;
}

export interface MessagesOverrides {
  /** Replaces the tag's own table (parent and English still fill gaps). */
  readonly table?: Partial<MessageTable>;
  readonly formatLocale?: LocaleTag;
  readonly direction?: Direction;
  /** false in production: a missing param never throws (contracts/localization-core.md § Behaviour). */
  readonly strict?: boolean;
}

/** The Messages of a locale: table → parent table → English; params formatted in the locale (FR-009). */
export function messagesFor(tag: LocaleTag, overrides?: MessagesOverrides): Messages {
  const chain = tableChain(tag);
  if (overrides?.table) chain[0] = overrides.table;
  return createMessages(chain, {
    formatLocale: overrides?.formatLocale ?? tag,
    direction: overrides?.direction ?? LOCALES[tag].direction,
    ...(overrides?.strict !== undefined ? { strict: overrides.strict } : {}),
  });
}

/** A locale not in the shipped list (pseudo-locales in test builds) described by its own table. */
export interface CustomLocalization {
  readonly tag: string;
  readonly table: Partial<MessageTable>;
  readonly formatLocale: LocaleTag;
  readonly direction: Direction;
}

/** Everything the UI needs for one language (data-model.md ResolvedLocalization). */
export function localizationFor(tagOrDefinition: LocaleTag | CustomLocalization, options?: { readonly strict?: boolean }): Localization {
  const strict = options?.strict !== undefined ? { strict: options.strict } : {};
  if (typeof tagOrDefinition === 'string') {
    const tag = tagOrDefinition;
    return {
      tag,
      formatLocale: tag,
      direction: LOCALES[tag].direction,
      messages: messagesFor(tag, strict),
      genderedLocale: isGenderedLocale(tag),
    };
  }
  const { tag, table, formatLocale, direction } = tagOrDefinition;
  return {
    tag,
    formatLocale,
    direction,
    messages: createMessages([table, EN_MESSAGES], { formatLocale, direction, ...strict }),
    genderedLocale: isGenderedTable(table),
  };
}

/** Whether GenderModel2 runs for wording and the feminine form can be chosen in this locale (003 FR-026, FR-037). */
export function isGenderedLocale(locale: LocaleTag): boolean {
  return LOCALES[locale].genderedForms;
}
