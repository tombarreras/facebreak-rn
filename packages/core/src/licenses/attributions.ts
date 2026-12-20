// Asset and model credits (007 data-model.md § AttributionRecord; FR-051, FR-052, FR-053; research
// A-21, A-22, A-31): every file under assets/ and every model matches exactly one record, and every
// record matches something, so an unattributed icon or model fails the build.
import type { AttributionRecord, LicenceEntry } from './schema.ts';
import { licenceEntryId } from './schema.ts';

export const ATTRIBUTIONS_FILE = 'assets/attributions.json';

export function attributionEntries(records: readonly AttributionRecord[]): LicenceEntry[] {
  return records.map((record) => ({
    id: licenceEntryId('asset', record.id, null),
    source: 'asset',
    name: record.title,
    version: null,
    licence: record.licence,
    text: `${record.credit}\n\nAuthor: ${record.author}\nSource: ${record.source} (${record.sourceUrl})\nLicence: ${record.licence}`,
    url: record.sourceUrl,
  }));
}

/** A repo-relative glob (`*` within a folder, `**` across folders, `?` one character) as a RegExp. */
export function globToRegExp(glob: string): RegExp {
  let pattern = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob.charAt(i);
    if (c === '*' && glob.charAt(i + 1) === '*') {
      pattern += '.*';
      i += 1;
      if (glob.charAt(i + 1) === '/') i += 1;
    } else if (c === '*') pattern += '[^/]*';
    else if (c === '?') pattern += '[^/]';
    else pattern += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${pattern}$`);
}

export interface AttributionCoverage {
  /** Asset files and models no record covers. */
  readonly missing: string[];
  /** Asset files and models more than one record covers. */
  readonly ambiguous: string[];
  /** Records that cover nothing. */
  readonly unused: string[];
}

export function checkAttributionCoverage(records: readonly AttributionRecord[], assetFiles: readonly string[], modelNames: readonly string[]): AttributionCoverage {
  const files = assetFiles.map((f) => f.replace(/\\/g, '/')).filter((f) => f !== ATTRIBUTIONS_FILE);
  const used = new Set<string>();
  const missing: string[] = [];
  const ambiguous: string[] = [];
  const matchers = records.map((record) => ({ record, globs: (record.files ?? []).map(globToRegExp) }));
  for (const file of files) {
    const matching = matchers.filter((m) => m.globs.some((g) => g.test(file)));
    if (matching.length === 0) missing.push(file);
    if (matching.length > 1) ambiguous.push(file);
    for (const m of matching) used.add(m.record.id);
  }
  for (const model of modelNames) {
    const matching = records.filter((r) => r.models === '*' || (Array.isArray(r.models) && r.models.includes(model)));
    if (matching.length === 0) missing.push(`model:${model}`);
    if (matching.length > 1) ambiguous.push(`model:${model}`);
    for (const r of matching) used.add(r.id);
  }
  const unused = records.filter((r) => !used.has(r.id)).map((r) => r.id);
  return { missing, ambiguous, unused };
}

/** True when the coverage has no problem. */
export function coverageOk(coverage: AttributionCoverage): boolean {
  return coverage.missing.length === 0 && coverage.ambiguous.length === 0 && coverage.unused.length === 0;
}
