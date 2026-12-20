// Builds the Settings screens' environment from the launch configuration (007 contracts/settings-ui.md):
// the process-wide settings controller and premium status, the app language's messages (008
// LocalizationProvider) and the decimal symbol for number entry (A-9; 008 decimalSymbol from CLDR).
// Production builds get the stubs of every src/testing/ module.
import type { AppVariant, EntitlementStatusSource, LocaleTag, Localization, Messages, Platform } from '@facebreak/core';
import { decimalSymbol, resolveLocale } from '@facebreak/core';

import type { LaunchConfig } from '../../adapters/launch-args';
import { preferredLocaleTags } from '../../adapters/locale/device-locales';
import { sharedAppServices } from '../live/live-environment';
import { appLocalization, currentPlatform } from '../localization/app-localization';
import { sharedPremium } from '../premium/premium-services';
import type { SettingsStore } from './SettingsScreen';

export interface SettingsEnvironment {
  readonly settings: SettingsStore;
  readonly messages: Messages;
  readonly localization: Localization;
  readonly locale: LocaleTag;
  readonly decimalSeparator: string;
  readonly premiumStatus: EntitlementStatusSource;
}

/**
 * The locale for number entry ("7,5" on a comma locale, 007 US2 AC2): the app language, or the
 * device's matched language while the app shows English although the device does not ask for it
 * (production before 008's release switch, research A-22).
 */
export function numberEntryLocale(display: Localization, device: readonly string[], platform: Platform): LocaleTag {
  if (display.formatLocale !== 'en') return display.formatLocale;
  return resolveLocale(device, platform);
}

export function createSettingsEnvironment(config: LaunchConfig, variant: AppVariant, localization: Localization = appLocalization(config)): SettingsEnvironment {
  const services = sharedAppServices(config, variant);
  const premium = sharedPremium(config, variant);
  return {
    settings: services.settings,
    messages: localization.messages,
    localization,
    locale: localization.formatLocale,
    decimalSeparator: decimalSymbol(numberEntryLocale(localization, preferredLocaleTags(), currentPlatform())),
    premiumStatus: premium.controller,
  };
}
