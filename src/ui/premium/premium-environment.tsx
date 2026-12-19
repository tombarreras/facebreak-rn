// Builds the Premium screen's environment from the launch configuration (006 contracts/premium-ui.md
// § Wiring): the process-wide controller and selection, the display locale's messages and, in test
// builds, the fake store's controls (production gets the stub, which renders nothing).
import type { AppVariant } from '@facebreak/core';
import { messagesFor } from '@facebreak/core';

import type { LaunchConfig } from '../../adapters/launch-args';
import { FakeStoreControls } from '../../testing/fake-store-controls';
import { testLocale } from '../../testing/test-locale';
import { sharedAppServices } from '../live/live-environment';
import type { PremiumRouteEnvironment } from './PremiumRoute';
import { sharedPremium } from './premium-services';

export function createPremiumEnvironment(config: LaunchConfig, variant: AppVariant): PremiumRouteEnvironment {
  const services = sharedAppServices(config, variant);
  const premium = sharedPremium(config, variant);
  const { locale } = testLocale(config.live.locale);
  return {
    premium: premium.controller,
    selection: services.selection,
    messages: messagesFor(locale),
    renderTestControls: () => <FakeStoreControls setup={premium.setup} />,
    onInteraction: () => services.review.interaction('premium'),
  };
}
