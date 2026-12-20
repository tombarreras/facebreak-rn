// The injectable preferred-language list (008 contracts/test-launch.md `locale`, widened from 003's
// en/es). Test-only: production builds replace this module with src/testing-stub/test-locale.ts.
import type { PseudoLocaleDefinition } from './pseudo-locales';
import { pseudoLocaleDefinition } from './pseudo-locales';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_LOCALE_KIND = 'FACEBREAK_TEST_LOCALE';

export interface TestLocale {
  readonly kind: string;
  /** The list given to resolveLocale in place of the device's; absent → the device list. */
  readonly tags?: readonly string[];
  /** A pseudo-locale (`en-XA`, `ar-XB`) asked for first in the list (research §10). */
  readonly pseudo?: PseudoLocaleDefinition;
}

/** The preferred list the launch argument asked for; nothing when it is absent (device list). */
export function testLocale(requested?: readonly string[]): TestLocale {
  if (requested === undefined || requested.length === 0) return { kind: TEST_LOCALE_KIND };
  const pseudo = pseudoLocaleDefinition(requested[0] ?? '');
  return pseudo ? { kind: TEST_LOCALE_KIND, tags: requested, pseudo } : { kind: TEST_LOCALE_KIND, tags: requested };
}
