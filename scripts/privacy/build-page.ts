// Renders the privacy notice (core PRIVACY_NOTICE, English messages) as the hosted policy page
// (007 contracts/privacy.md § Hosted page; FR-041, A-16, A-18): artifacts/privacy-site/privacy/index.html
// plus artifacts/privacy-site/index.html redirecting to privacy/. Static HTML only: no script, no
// external resource, no cookies. The Pages workflow runs it with FACEBREAK_PRIVACY_EMAIL from `vars`.
//
//   node scripts/privacy/build-page.ts [--out <dir>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { PrivacyConfig } from '@facebreak/core';
import { EN, fillPrivacyText, PRIVACY_NOTICE_UPDATED, renderPrivacyNotice } from '@facebreak/core';

export const PRIVACY_POLICY_URL = 'https://tombarreras.github.io/facebreak-rn/privacy/';
export const PRIVACY_EMAIL_ENV = 'FACEBREAK_PRIVACY_EMAIL';

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function renderPolicyPage(config: PrivacyConfig): string {
  const sections = renderPrivacyNotice(EN, config);
  const email = escapeHtml(config.contactEmail);
  const body = sections
    .map((section) => {
      const paragraphs = section.body.map((text) => `    <p>${escapeHtml(text).replace(email, `<a href="mailto:${email}">${email}</a>`)}</p>`);
      return [`  <section id="${section.id}">`, `    <h2>${escapeHtml(section.heading)}</h2>`, ...paragraphs, '  </section>'].join('\n');
    })
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FaceBreak: ${escapeHtml(EN('privacy.title'))}</title>
<link rel="canonical" href="${escapeHtml(config.policyUrl)}">
<style>
body { font-family: system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; color: #1a1a1a; }
h1 { font-size: 1.75rem; }
h2 { font-size: 1.25rem; margin-top: 1.75rem; }
footer { margin-top: 2rem; color: #555; font-size: 0.9rem; }
</style>
</head>
<body>
<main>
  <h1>FaceBreak: ${escapeHtml(EN('privacy.title'))}</h1>
${body}
</main>
<footer>
  <p>${escapeHtml(fillPrivacyText(EN('privacy.updated'), config))}</p>
  <p><a href="${escapeHtml(config.policyUrl)}">${escapeHtml(config.policyUrl)}</a></p>
</footer>
</body>
</html>
`;
}

/** The site root: a meta refresh to privacy/ (no script). */
export function renderRedirectPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=privacy/">
<link rel="canonical" href="privacy/">
<title>FaceBreak</title>
</head>
<body>
<p><a href="privacy/">FaceBreak privacy policy</a></p>
</body>
</html>
`;
}

export function buildPrivacySite(outDir: string, config: PrivacyConfig): void {
  mkdirSync(join(outDir, 'privacy'), { recursive: true });
  writeFileSync(join(outDir, 'privacy', 'index.html'), renderPolicyPage(config));
  writeFileSync(join(outDir, 'index.html'), renderRedirectPage());
}

/** The contact email from the environment; unset or invalid fails, never publishing a placeholder. */
export function contactEmailFromEnv(env: Record<string, string | undefined>): string {
  const value = env[PRIVACY_EMAIL_ENV]?.trim();
  if (value === undefined || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new Error(`${PRIVACY_EMAIL_ENV} must be set to the developer contact email (repository variable) before the privacy page can be built`);
  }
  return value;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  try {
    const outDir = resolve(values.out ?? join(repoRoot, 'artifacts', 'privacy-site'));
    buildPrivacySite(outDir, { policyUrl: PRIVACY_POLICY_URL, contactEmail: contactEmailFromEnv(process.env) });
    console.log(`privacy: wrote ${join(outDir, 'privacy', 'index.html')} (updated ${PRIVACY_NOTICE_UPDATED})`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
