// The hosted privacy page (007 contracts/privacy.md § Hosted page; T051, FR-041, A-18).
import { EN, PRIVACY_NOTICE } from '@facebreak/core';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildPrivacySite, contactEmailFromEnv, escapeHtml, PRIVACY_POLICY_URL, renderPolicyPage, renderRedirectPage } from './build-page.ts';

const CONFIG = { policyUrl: PRIVACY_POLICY_URL, contactEmail: 'someone@example.com' };

describe('scripts/privacy/build-page.ts', () => {
  const page = renderPolicyPage(CONFIG);

  it('uses the same policy URL as app.config.ts', () => {
    const appConfig = readFileSync(join(__dirname, '..', '..', 'app.config.ts'), 'utf8');
    expect(appConfig).toContain(`export const PRIVACY_POLICY_URL = '${PRIVACY_POLICY_URL}';`);
  });

  it("contains every section's heading and body", () => {
    for (const section of PRIVACY_NOTICE) {
      expect(page).toContain(escapeHtml(EN(section.heading)));
      for (const key of section.body) {
        const text = EN(key).replaceAll('{email}', '');
        expect(page).toContain(escapeHtml(text));
      }
    }
  });

  it('contains the URL and the email', () => {
    expect(page).toContain(PRIVACY_POLICY_URL);
    expect(page).toContain('someone@example.com');
    expect(page).toContain('mailto:someone@example.com');
  });

  it('has no script and no external resource other than links', () => {
    for (const html of [page, renderRedirectPage()]) {
      expect(html).not.toMatch(/<script/i);
      expect(html).not.toMatch(/<(img|iframe|object|embed|video|audio)\b/i);
      expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/i);
      expect(html).not.toMatch(/src=/i);
      expect(html).not.toMatch(/url\(/i);
    }
  });

  it('the root index.html redirects to privacy/', () => {
    expect(renderRedirectPage()).toMatch(/<meta http-equiv="refresh" content="0; url=privacy\/">/);
  });

  it('writes both files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'facebreak-privacy-'));
    try {
      buildPrivacySite(dir, CONFIG);
      expect(readFileSync(join(dir, 'privacy', 'index.html'), 'utf8')).toBe(page);
      expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(renderRedirectPage());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses to build without a valid contact email, never publishing a placeholder', () => {
    expect(() => contactEmailFromEnv({})).toThrow(/FACEBREAK_PRIVACY_EMAIL/);
    expect(() => contactEmailFromEnv({ FACEBREAK_PRIVACY_EMAIL: 'nope' })).toThrow(/FACEBREAK_PRIVACY_EMAIL/);
    expect(contactEmailFromEnv({ FACEBREAK_PRIVACY_EMAIL: ' someone@example.com ' })).toBe('someone@example.com');
  });
});
