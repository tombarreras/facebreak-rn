// Production replacement for src/testing/test-locale.ts (metro.config.js, 001 research A-34).
// Same exports: always English whatever is asked (003 research A-5).
import type { AppLocale } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_LOCALE_KIND = 'test-locale-stub';

export interface TestLocale {
  readonly kind: string;
  readonly locale: AppLocale;
}

export function testLocale(_requested?: AppLocale): TestLocale {
  return { kind: TEST_LOCALE_KIND, locale: 'en' };
}
