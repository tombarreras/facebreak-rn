// The privacy notice (007 data-model.md § PrivacyNotice, contracts/privacy.md § Notice structure;
// FR-040, FR-041, A-18): one structured document of message keys, rendered as native text by the
// app's Privacy screen and as static HTML by scripts/privacy/build-page.ts, so the in-app notice
// and the hosted policy cannot drift.
import type { MessageKey, Messages } from '../i18n/messages.ts';

export type PrivacySectionId = 'onDevice' | 'noTracking' | 'network' | 'stored' | 'permissions' | 'contact';

export interface PrivacySection {
  readonly id: PrivacySectionId;
  readonly heading: MessageKey;
  readonly body: readonly MessageKey[];
}

export interface PrivacyConfig {
  /** The hosted policy (https). */
  readonly policyUrl: string;
  /** The developer contact shown in both store listings (A-5, A-17). */
  readonly contactEmail: string;
}

/** Changed together with the notice's text (contracts/privacy.md § Notice structure). */
export const PRIVACY_NOTICE_UPDATED = '2026-12-22';

export const PRIVACY_NOTICE: readonly PrivacySection[] = [
  { id: 'onDevice', heading: 'privacy.onDevice.heading', body: ['privacy.onDevice.body'] },
  { id: 'noTracking', heading: 'privacy.noTracking.heading', body: ['privacy.noTracking.body'] },
  { id: 'network', heading: 'privacy.network.heading', body: ['privacy.network.mlkit', 'privacy.network.body'] },
  { id: 'stored', heading: 'privacy.stored.heading', body: ['privacy.stored.body'] },
  { id: 'permissions', heading: 'privacy.permissions.heading', body: ['privacy.permissions.body'] },
  { id: 'contact', heading: 'privacy.contact.heading', body: ['privacy.contact.body'] },
];

export interface RenderedPrivacySection {
  readonly id: PrivacySectionId;
  readonly heading: string;
  readonly body: readonly string[];
}

/** Substitutes `{email}`, `{url}` and `{date}` into a notice text. */
/** The privacy placeholders as message params (008 FR-015: substituted by the message format). */
export function privacyParams(config: PrivacyConfig): { readonly email: string; readonly url: string; readonly date: string } {
  return { email: config.contactEmail, url: config.policyUrl, date: PRIVACY_NOTICE_UPDATED };
}

export function fillPrivacyText(text: string, config: PrivacyConfig): string {
  return text.replaceAll('{email}', config.contactEmail).replaceAll('{url}', config.policyUrl).replaceAll('{date}', PRIVACY_NOTICE_UPDATED);
}

/** The notice's sections as text, in order. */
export function renderPrivacyNotice(messages: Messages, config: PrivacyConfig): readonly RenderedPrivacySection[] {
  return PRIVACY_NOTICE.map((section) => ({
    id: section.id,
    heading: messages(section.heading, privacyParams(config)),
    body: section.body.map((key) => messages(key, privacyParams(config))),
  }));
}
