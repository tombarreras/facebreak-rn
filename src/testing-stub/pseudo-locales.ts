// Production replacement for src/testing/pseudo-locales.ts (metro.config.js, 001 research A-34):
// same exports, no pseudo-locale (008 FR-032). It must not name the pseudo tags.
import type { CustomLocalization, Direction, LocaleTag, MessageTable, PseudoMode } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const PSEUDO_LOCALE_KIND = 'pseudo-locales-stub';

export interface PseudoLocaleDefinition extends CustomLocalization {
  readonly kind: string;
  readonly tag: string;
  readonly direction: Direction;
  readonly formatLocale: LocaleTag;
  readonly mode: PseudoMode;
  readonly table: Partial<MessageTable>;
}

export const PSEUDO_LOCALE_TAGS: readonly string[] = [];

export function isPseudoLocaleTag(_tag: string): boolean {
  return false;
}

export function pseudoLocaleDefinition(_tag: string): PseudoLocaleDefinition | undefined {
  return undefined;
}
