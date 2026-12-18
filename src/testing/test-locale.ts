// The injectable display locale (003 contracts/test-launch.md `locale`, FR-026). Test-only:
// production builds replace this module with src/testing-stub/test-locale.ts, which is always en
// (research A-5: the app is English until the locale feature ships).
import type { AppLocale } from '@facebreak/core';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_LOCALE_KIND = 'FACEBREAK_TEST_LOCALE';

export interface TestLocale {
  readonly kind: string;
  readonly locale: AppLocale;
}

/** The locale the launch argument asked for. */
export function testLocale(requested: AppLocale): TestLocale {
  return { kind: TEST_LOCALE_KIND, locale: requested };
}
