// Pseudo-locales for test builds (008 research §10, FR-032, US7): `en-XA` (accented, expanded,
// bracketed) and `ar-XB` (the English text in a right-to-left override, laid out RTL). JS-only:
// they never reach the platform locale lists. Production builds replace this module with
// src/testing-stub/pseudo-locales.ts, which knows no pseudo-locale.
import type { CustomLocalization, Direction, LocaleTag, MessageTable, PseudoMode } from '@facebreak/core';
import { EN_MESSAGES, pseudoLocalizeTable } from '@facebreak/core';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const PSEUDO_LOCALE_KIND = 'FACEBREAK_PSEUDO_LOCALE';

/** data-model.md PseudoLocaleDefinition, plus the table built from English. */
export interface PseudoLocaleDefinition extends CustomLocalization {
  readonly kind: string;
  readonly tag: 'en-XA' | 'ar-XB';
  readonly direction: Direction;
  readonly formatLocale: LocaleTag;
  readonly mode: PseudoMode;
  readonly table: Partial<MessageTable>;
}

const DEFINITIONS = {
  'en-XA': { direction: 'ltr', formatLocale: 'en', mode: 'accented' },
  'ar-XB': { direction: 'rtl', formatLocale: 'ar', mode: 'bidi' },
} as const;

export const PSEUDO_LOCALE_TAGS: readonly string[] = Object.keys(DEFINITIONS);

const cache = new Map<string, PseudoLocaleDefinition>();

/** Whether a `locale` launch-argument entry names a pseudo-locale. */
export function isPseudoLocaleTag(tag: string): boolean {
  return Object.hasOwn(DEFINITIONS, tag);
}

/** The pseudo-locale a tag names, with its table from EN_MESSAGES; undefined otherwise. */
export function pseudoLocaleDefinition(tag: string): PseudoLocaleDefinition | undefined {
  if (!isPseudoLocaleTag(tag)) return undefined;
  const cached = cache.get(tag);
  if (cached) return cached;
  const { direction, formatLocale, mode } = DEFINITIONS[tag as keyof typeof DEFINITIONS];
  const definition: PseudoLocaleDefinition = {
    kind: PSEUDO_LOCALE_KIND,
    tag: tag as PseudoLocaleDefinition['tag'],
    direction,
    formatLocale,
    mode,
    table: pseudoLocalizeTable(EN_MESSAGES, mode),
  };
  cache.set(tag, definition);
  return definition;
}
