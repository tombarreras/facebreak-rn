// The licence list's shapes (007 data-model.md § LicenceEntry, § AttributionRecord;
// contracts/licenses-build.md § Core). Generated at build time, bundled with the app (FR-050).

export type LicenceSource = 'npm' | 'android' | 'ios' | 'asset';
export type LicencePlatform = 'android' | 'ios' | 'js-only';

export interface LicenceEntry {
  /** Stable slug: `${source}:${name}@${version}`, lower-cased (no `@version` without a version). */
  readonly id: string;
  readonly source: LicenceSource;
  /** Package, Maven group:artifact, pod, or asset title. */
  readonly name: string;
  readonly version: string | null;
  /** SPDX expression or known licence name. */
  readonly licence: string;
  /** The full licence or attribution text (never empty, FR-054). */
  readonly text: string;
  /** Homepage, terms or credit link. */
  readonly url: string | null;
}

export interface LicenceList {
  readonly version: 1;
  /** `js-only` exists only in prepare/Jest builds; built apps carry their platform (A-32). */
  readonly platform: LicencePlatform;
  readonly generatedFrom: readonly string[];
  readonly entries: readonly LicenceEntry[];
}

export interface AttributionRecord {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly source: string;
  readonly sourceUrl: string;
  readonly licence: string;
  readonly credit: string;
  /** Repo-relative globs under assets/. */
  readonly files?: readonly string[];
  /** Model names from golden/models.lock.json, or '*' for every model. */
  readonly models?: readonly string[] | '*';
}

export interface NpmPackageInput {
  readonly name: string;
  readonly version: string;
  readonly licenseField: string | null;
  readonly licenseFileText: string | null;
  readonly homepage: string | null;
}

export interface MavenInput {
  readonly group: string;
  readonly artifact: string;
  readonly version: string;
  readonly pomLicenses: readonly { readonly name: string | null; readonly url: string | null }[];
}

export interface PodInput {
  readonly name: string;
  readonly version: string;
  readonly licenseType: string | null;
  readonly text: string | null;
}

export interface KnownLicences {
  /** SPDX identifier → full licence text (scripts/licenses/texts/<SPDX>.txt). */
  readonly spdxTexts: Readonly<Record<string, string>>;
  /** Licence URL (as in a POM) → licence name and text (Google SDK terms, A-20). */
  readonly byUrl: Readonly<Record<string, { readonly licence: string; readonly text: string }>>;
  /** Licence name (as in a POM) → SPDX identifier. */
  readonly byName: Readonly<Record<string, string>>;
}

/** A component without an identifiable licence or text; names every offender (FR-053). */
export class LicenceError extends Error {
  readonly components: string[];

  constructor(components: readonly string[], detail = 'no identifiable licence or licence text') {
    super(`Licence check failed (${detail}): ${components.join(', ')}`);
    this.name = 'LicenceError';
    this.components = [...components];
  }
}

export function licenceEntryId(source: LicenceSource, name: string, version: string | null): string {
  return `${source}:${name}${version ? `@${version}` : ''}`.toLowerCase();
}
