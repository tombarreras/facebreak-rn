// Builds the Settings screens' environment from the launch configuration (007 contracts/settings-ui.md):
// the process-wide settings controller and premium status, the display locale's messages and the
// locale's decimal separator (A-9). Production builds get the stubs of every src/testing/ module.
import type { AppLocale, AppVariant, EntitlementStatusSource, Messages } from '@facebreak/core';
import { messagesFor } from '@facebreak/core';

import type { LaunchConfig } from '../../adapters/launch-args';
import { decimalSeparator } from '../../adapters/locale/decimal-separator';
import { testLocale } from '../../testing/test-locale';
import { sharedAppServices } from '../live/live-environment';
import { sharedPremium } from '../premium/premium-services';
import type { SettingsStore } from './SettingsScreen';

export interface SettingsEnvironment {
  readonly settings: SettingsStore;
  readonly messages: Messages;
  readonly locale: AppLocale;
  readonly decimalSeparator: string;
  readonly premiumStatus: EntitlementStatusSource;
}

/** The device's locale for number entry ("7,5" on a comma locale, US2 AC2); the display locale in test builds. */
export function deviceNumberLocale(display: AppLocale, requested: AppLocale): string {
  if (display !== 'en' || requested !== 'en') return display;
  try {
    return new Intl.NumberFormat().resolvedOptions().locale;
  } catch {
    return 'en';
  }
}

export function createSettingsEnvironment(config: LaunchConfig, variant: AppVariant): SettingsEnvironment {
  const services = sharedAppServices(config, variant);
  const premium = sharedPremium(config, variant);
  const { locale } = testLocale(config.live.locale);
  return {
    settings: services.settings,
    messages: messagesFor(locale),
    locale,
    decimalSeparator: decimalSeparator(deviceNumberLocale(locale, config.live.locale)),
    premiumStatus: premium.controller,
  };
}
