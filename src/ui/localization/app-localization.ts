// The app's resolved localization (008 contracts/platform-and-ui.md, FR-008, FR-009): the test
// override's list (src/testing/test-locale.ts; the production stub's until T085) or the device's
// preferred list, matched by the core's resolveLocale. A pseudo-locale asked for in a test build
// becomes a CustomLocalization. Production never throws on a missing parameter (strict: false).
import type { Localization, Platform as LocalePlatform } from '@facebreak/core';
import { localizationFor, resolveLocale } from '@facebreak/core';
import { Platform } from 'react-native';

import type { LaunchConfig } from '../../adapters/launch-args';
import { preferredLocaleTags } from '../../adapters/locale/device-locales';
import { testLocale } from '../../testing/test-locale';

export function currentPlatform(): LocalePlatform {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

/** The localization for a launch configuration and a device preferred list. */
export function appLocalization(config: LaunchConfig, device: readonly string[] = preferredLocaleTags(), platform: LocalePlatform = currentPlatform()): Localization {
  const override = testLocale(config.live.locale);
  if (override.pseudo) return localizationFor(override.pseudo, { strict: false });
  return localizationFor(resolveLocale(override.tags ?? device, platform), { strict: false });
}
