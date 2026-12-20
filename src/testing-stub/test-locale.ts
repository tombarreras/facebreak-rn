// Production replacement for src/testing/test-locale.ts (metro.config.js, 001 research A-34). Same
// exports. The release rules C1/C10/C11 pass (008 research A-22, T085), so production follows the
// device's preferred list: the stub ignores the request and never offers a pseudo-locale.
import type { PseudoLocaleDefinition } from './pseudo-locales';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_LOCALE_KIND = 'test-locale-stub';

export interface TestLocale {
  readonly kind: string;
  readonly tags?: readonly string[];
  readonly pseudo?: PseudoLocaleDefinition;
}

export function testLocale(_requested?: readonly string[]): TestLocale {
  return { kind: TEST_LOCALE_KIND };
}
