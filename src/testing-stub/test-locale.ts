// Production replacement for src/testing/test-locale.ts (metro.config.js, 001 research A-34). Same
// exports. Until the release rules C1/C10/C11 pass (008 research A-22, T085), production stays on
// English whatever the device asks; T085 removes `tags` so production follows the device list.
import type { PseudoLocaleDefinition } from './pseudo-locales';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_LOCALE_KIND = 'test-locale-stub';

export interface TestLocale {
  readonly kind: string;
  readonly tags?: readonly string[];
  readonly pseudo?: PseudoLocaleDefinition;
}

export function testLocale(_requested?: readonly string[]): TestLocale {
  return { kind: TEST_LOCALE_KIND, tags: ['en'] };
}
