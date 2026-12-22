import { describe, expect, it } from '@jest/globals';

import { EN, EN_MESSAGES } from '../i18n/en.ts';
import { fillPrivacyText, PRIVACY_NOTICE, PRIVACY_NOTICE_UPDATED, renderPrivacyNotice } from './notice.ts';

const CONFIG = { policyUrl: 'https://tombarreras.github.io/facebreak-rn/privacy/', contactEmail: 'privacy@example.invalid' };

describe('PRIVACY_NOTICE (data-model.md § PrivacyNotice)', () => {
  it('has the six sections in order, each with existing heading and body keys', () => {
    expect(PRIVACY_NOTICE.map((s) => s.id)).toEqual(['onDevice', 'noTracking', 'network', 'stored', 'permissions', 'contact']);
    for (const section of PRIVACY_NOTICE) {
      expect(EN_MESSAGES[section.heading]).toBeTruthy();
      expect(section.body.length).toBeGreaterThan(0);
      for (const key of section.body) expect(EN_MESSAGES[key]).toBeTruthy();
    }
  });

  it('renders with {email}, {url} and {date} substituted', () => {
    const rendered = renderPrivacyNotice(EN, CONFIG);
    expect(rendered.find((s) => s.id === 'contact')?.body).toEqual(['Questions about privacy: privacy@example.invalid']);
    expect(fillPrivacyText('See {url} ({date}), {email}', CONFIG)).toBe(`See ${CONFIG.policyUrl} (${PRIVACY_NOTICE_UPDATED}), privacy@example.invalid`);
    for (const section of rendered) for (const text of [section.heading, ...section.body]) expect(text).not.toMatch(/\{(email|url|date)\}/);
  });

  it('the English text covers every FR-040 point', () => {
    const text = renderPrivacyNotice(EN, CONFIG)
      .flatMap((s) => [s.heading, ...s.body])
      .join('\n');
    // On-device processing; nothing leaves the device unless shared.
    expect(text).toMatch(/on your device/);
    expect(text).toMatch(/never leave your device, unless you choose to share/);
    // No ads or tracking; ML Kit's diagnostics disclosed (FR-040 amended 2026-12-22, A-45).
    expect(text).toMatch(/no advertising and no tracking/);
    expect(text).toMatch(/Google's ML Kit/);
    expect(text).toMatch(/Your photos, camera frames and results are never sent/);
    // Otherwise network only for the store.
    expect(text).toMatch(/only other network use is your app store's purchase and restore service/);
    // Stored items, the last classifier and review timing included.
    for (const item of ['settings', 'the last classifier you chose', 'last asked for a review', 'Premium status', 'temporary images']) expect(text).toContain(item);
    // Camera and photo picker.
    expect(text).toMatch(/camera is used only to classify faces/);
    expect(text).toMatch(/system photo picker/);
    // Contact.
    expect(text).toContain(CONFIG.contactEmail);
  });

  it('the update date is an ISO date', () => {
    expect(PRIVACY_NOTICE_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
