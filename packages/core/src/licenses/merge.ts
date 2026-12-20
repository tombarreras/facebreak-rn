// Licence entries from the three dependency trees and the merged, validated list (007
// contracts/licenses-build.md § Core; FR-050, FR-053, FR-054; research A-19, A-20). Any component
// without an identifiable licence and text is an error naming it: the build fails (US5 AC2).
import type { KnownLicences, LicenceEntry, LicenceList, MavenInput, NpmPackageInput, PodInput } from './schema.ts';
import { LicenceError, licenceEntryId } from './schema.ts';

const NON_LICENCES = new Set(['UNLICENSED', 'UNLICENCED', 'NONE', 'NOASSERTION', '']);
const SPDX_OPERATORS = new Set(['AND', 'OR', 'WITH']);

/** The SPDX identifiers in an expression such as "(MIT OR Apache-2.0)". */
export function spdxIdentifiers(expression: string): string[] {
  return (expression.match(/[A-Za-z0-9.+-]+/g) ?? []).filter((token) => !SPDX_OPERATORS.has(token.toUpperCase()));
}

function textForExpression(expression: string, known: KnownLicences): string | null {
  const texts = spdxIdentifiers(expression)
    .map((id) => known.spdxTexts[id] ?? known.spdxTexts[id.replace(/\+$/, '')])
    .filter((t): t is string => typeof t === 'string' && t.trim() !== '');
  return texts.length > 0 ? texts.join('\n\n') : null;
}

const nonEmpty = (text: string | null | undefined): text is string => typeof text === 'string' && text.trim() !== '';

export function npmEntries(inputs: readonly NpmPackageInput[], known: KnownLicences): LicenceEntry[] {
  const entries: LicenceEntry[] = [];
  const offenders: string[] = [];
  for (const input of inputs) {
    const field = input.licenseField?.trim() ?? '';
    const component = `${input.name}@${input.version}`;
    const seeFile = /^SEE LICEN[CS]E IN /i.test(field);
    if (NON_LICENCES.has(field.toUpperCase()) || (seeFile && !nonEmpty(input.licenseFileText))) {
      offenders.push(component);
      continue;
    }
    const licence = seeFile ? 'Custom (see licence text)' : field;
    const text = nonEmpty(input.licenseFileText) ? input.licenseFileText : textForExpression(field, known);
    if (!nonEmpty(text)) {
      offenders.push(component);
      continue;
    }
    entries.push({ id: licenceEntryId('npm', input.name, input.version), source: 'npm', name: input.name, version: input.version, licence, text, url: input.homepage });
  }
  if (offenders.length > 0) throw new LicenceError(offenders);
  return entries;
}

/** POM URLs differ only in scheme, "www." and a trailing slash. */
export function normaliseLicenceUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
}

function byUrl(known: KnownLicences, url: string): { licence: string; text: string } | null {
  const wanted = normaliseLicenceUrl(url);
  for (const [key, value] of Object.entries(known.byUrl)) if (normaliseLicenceUrl(key) === wanted) return value;
  return null;
}

export function mavenEntries(inputs: readonly MavenInput[], known: KnownLicences): LicenceEntry[] {
  const entries: LicenceEntry[] = [];
  const offenders: string[] = [];
  for (const input of inputs) {
    const name = `${input.group}:${input.artifact}`;
    const resolved: { licence: string; text: string; url: string | null }[] = [];
    let unknown = input.pomLicenses.length === 0;
    for (const pom of input.pomLicenses) {
      const viaUrl = pom.url ? byUrl(known, pom.url) : null;
      if (viaUrl) {
        resolved.push({ ...viaUrl, url: pom.url });
        continue;
      }
      const spdx = pom.name ? (known.byName[pom.name.trim()] ?? (known.spdxTexts[pom.name.trim()] ? pom.name.trim() : undefined)) : undefined;
      const text = spdx ? known.spdxTexts[spdx] : undefined;
      if (spdx && nonEmpty(text)) resolved.push({ licence: spdx, text, url: pom.url });
      else unknown = true;
    }
    if (unknown || resolved.length === 0) {
      offenders.push(`${name}:${input.version}`);
      continue;
    }
    entries.push({
      id: licenceEntryId('android', name, input.version),
      source: 'android',
      name,
      version: input.version,
      licence: resolved.map((r) => r.licence).join(' AND '),
      text: resolved.map((r) => r.text).join('\n\n'),
      url: resolved.find((r) => r.url)?.url ?? null,
    });
  }
  if (offenders.length > 0) throw new LicenceError(offenders);
  return entries;
}

export function podEntries(inputs: readonly PodInput[], _known: KnownLicences): LicenceEntry[] {
  const entries: LicenceEntry[] = [];
  const offenders: string[] = [];
  for (const input of inputs) {
    if (!nonEmpty(input.text)) {
      offenders.push(`${input.name}@${input.version}`);
      continue;
    }
    const licence = nonEmpty(input.licenseType) ? input.licenseType.trim() : 'See licence text';
    entries.push({ id: licenceEntryId('ios', input.name, input.version), source: 'ios', name: input.name, version: input.version, licence, text: input.text, url: null });
  }
  if (offenders.length > 0) throw new LicenceError(offenders);
  return entries;
}

/** Attributions first (FR-051), then by name and version; deduped on source + name + version. */
export function compareEntries(a: LicenceEntry, b: LicenceEntry): number {
  const rank = (e: LicenceEntry) => (e.source === 'asset' ? 0 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en');
  if (byName !== 0) return byName;
  const byVersion = (a.version ?? '').localeCompare(b.version ?? '', 'en');
  if (byVersion !== 0) return byVersion;
  return a.source.localeCompare(b.source, 'en');
}

export function buildLicenceList(platform: LicenceList['platform'], parts: readonly (readonly LicenceEntry[])[], generatedFrom: readonly string[]): LicenceList {
  const seen = new Map<string, LicenceEntry>();
  const offenders: string[] = [];
  for (const entry of parts.flat()) {
    if (!nonEmpty(entry.licence) || !nonEmpty(entry.text)) {
      offenders.push(`${entry.name}${entry.version ? `@${entry.version}` : ''}`);
      continue;
    }
    const key = `${entry.source}\u0000${entry.name}\u0000${entry.version ?? ''}`;
    if (!seen.has(key)) seen.set(key, entry);
  }
  if (offenders.length > 0) throw new LicenceError(offenders);
  return { version: 1, platform, generatedFrom: [...generatedFrom], entries: [...seen.values()].sort(compareEntries) };
}
