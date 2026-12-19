// The hosted privacy policy URL and the contact email (007 contracts/privacy.md § Configuration,
// A-16, A-17), written into the app config's `extra` by app.config.ts at build time.
import Constants from 'expo-constants';

import type { PrivacyConfig } from '@facebreak/core';

/** Same values as app.config.ts; used only if `extra` is missing (never in a prebuilt app). */
const FALLBACK: PrivacyConfig = {
  policyUrl: 'https://tombarreras.github.io/facebreak-rn/privacy/',
  contactEmail: 'privacy@example.invalid',
};

export function privacyConfig(): PrivacyConfig {
  const extra = (Constants.expoConfig?.extra ?? {}) as { privacyPolicyUrl?: unknown; privacyContactEmail?: unknown };
  return {
    policyUrl: typeof extra.privacyPolicyUrl === 'string' && extra.privacyPolicyUrl !== '' ? extra.privacyPolicyUrl : FALLBACK.policyUrl,
    contactEmail: typeof extra.privacyContactEmail === 'string' && extra.privacyContactEmail !== '' ? extra.privacyContactEmail : FALLBACK.contactEmail,
  };
}
