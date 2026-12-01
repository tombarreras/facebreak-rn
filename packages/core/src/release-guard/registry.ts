// The registry of test-only surfaces and its rules (009 contracts/release-guard.md; data-model.md
// "Test-only surface"). Pure: the release guard (scripts/verify/release-guard/) reads the files and
// the bundles and passes them in.

export type SurfaceKind = 'code' | 'data';
export type MarkerMode = 'test' | 'production';

export interface Surface {
  /** Unique, kebab-case. */
  readonly name: string;
  /** Owning spec folder, e.g. 001-test-ci-foundation. */
  readonly spec: string;
  /** Requirement in that spec, e.g. FR-006. */
  readonly requirement: string;
  readonly kind: SurfaceKind;
  /** Strings that only this surface puts into a bundle. */
  readonly markers: readonly string[];
  /** Paths relative to src/testing/; a path ending in `/` covers a folder. */
  readonly modules: readonly string[];
  /** True when the surface includes native code (adds the release-package scan). */
  readonly native?: boolean;
}

export interface SurfaceRegistry {
  readonly version: 1;
  readonly surfaces: readonly Surface[];
}

/** A module under src/testing/: path relative to that folder (forward slashes) and its source. */
export interface SourceModule {
  readonly path: string;
  readonly source: string;
}

/** A file of an exported bundle, with a path for messages. */
export interface BundleFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export type CoverageFindingKind = 'unregistered' | 'registered-twice' | 'stale' | 'marker-not-in-source';
export type MarkerFindingKind = 'missing-from-test-bundle' | 'found-in-production';

export interface Finding<K extends string> {
  readonly kind: K;
  readonly surface?: string;
  readonly module?: string;
  readonly marker?: string;
  readonly file?: string;
  readonly message: string;
}

export type CoverageFinding = Finding<CoverageFindingKind>;
export type MarkerFinding = Finding<MarkerFindingKind>;

export const REGISTRY_PATH = 'scripts/verify/release-guard/surfaces.json';
export const MARKER_PATTERN = /^FACEBREAK_[A-Z0-9_]{6,}$/;
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KINDS: readonly SurfaceKind[] = ['code', 'data'];

/** A problem with surfaces.json itself; the message starts with `surfaces.json: `. */
export class SurfaceRegistryError extends Error {
  constructor(problem: string) {
    super(`surfaces.json: ${problem}`);
    this.name = 'SurfaceRegistryError';
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function stringList(value: unknown, where: string, field: string): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new SurfaceRegistryError(`${where}: ${field} must be a non-empty list of strings`);
  const out: string[] = [];
  for (const item of value) {
    if (!nonEmptyString(item)) throw new SurfaceRegistryError(`${where}: ${field} has an empty or non-string entry`);
    if (out.includes(item)) throw new SurfaceRegistryError(`${where}: ${field} lists "${item}" twice`);
    out.push(item);
  }
  return out;
}

/** Validates the registry JSON (already parsed) and returns it typed. */
export function parseSurfaceRegistry(value: unknown): SurfaceRegistry {
  if (!isRecord(value)) throw new SurfaceRegistryError('must be a JSON object');
  if (value.version !== 1) throw new SurfaceRegistryError('version must be 1');
  if (!Array.isArray(value.surfaces)) throw new SurfaceRegistryError('surfaces must be a list');
  const surfaces: Surface[] = [];
  const markerOwner = new Map<string, string>();
  value.surfaces.forEach((raw, index) => {
    if (!isRecord(raw)) throw new SurfaceRegistryError(`surfaces[${index}] must be an object`);
    const name = raw.name;
    if (!nonEmptyString(name) || !NAME_PATTERN.test(name)) {
      throw new SurfaceRegistryError(`surfaces[${index}]: name must be kebab-case (got ${JSON.stringify(name)})`);
    }
    const where = `surface ${name}`;
    if (surfaces.some((s) => s.name === name)) throw new SurfaceRegistryError(`surface name ${name} is not unique`);
    if (!nonEmptyString(raw.spec)) throw new SurfaceRegistryError(`${where}: spec must be a spec folder name`);
    if (!nonEmptyString(raw.requirement)) throw new SurfaceRegistryError(`${where}: requirement must be a requirement ID`);
    if (typeof raw.kind !== 'string' || !(KINDS as readonly string[]).includes(raw.kind)) {
      throw new SurfaceRegistryError(`${where}: kind must be code or data (got ${JSON.stringify(raw.kind)})`);
    }
    const markers = stringList(raw.markers, where, 'markers');
    for (const marker of markers) {
      if (!MARKER_PATTERN.test(marker)) throw new SurfaceRegistryError(`${where}: marker ${marker} does not match ${MARKER_PATTERN.source}`);
      const owner = markerOwner.get(marker);
      if (owner !== undefined) throw new SurfaceRegistryError(`marker ${marker} is used by both ${owner} and ${name}`);
      markerOwner.set(marker, name);
    }
    const modules = stringList(raw.modules, where, 'modules');
    for (const module of modules) {
      if (module.startsWith('/') || module.split('/').includes('..') || module.includes('\\')) {
        throw new SurfaceRegistryError(`${where}: module ${module} must be a path relative to src/testing/ with forward slashes`);
      }
    }
    if (raw.native !== undefined && typeof raw.native !== 'boolean') throw new SurfaceRegistryError(`${where}: native must be true or false`);
    const known = new Set(['name', 'spec', 'requirement', 'kind', 'markers', 'modules', 'native']);
    const extra = Object.keys(raw).filter((k) => !known.has(k));
    if (extra.length > 0) throw new SurfaceRegistryError(`${where}: unknown field(s) ${extra.join(', ')}`);
    surfaces.push({
      name,
      spec: raw.spec,
      requirement: raw.requirement,
      kind: raw.kind as SurfaceKind,
      markers,
      modules,
      ...(raw.native !== undefined ? { native: raw.native } : {}),
    });
  });
  for (let i = 1; i < surfaces.length; i++) {
    const previous = surfaces[i - 1]?.name ?? '';
    const current = surfaces[i]?.name ?? '';
    if (previous > current) throw new SurfaceRegistryError(`surfaces must be sorted by name (${current} comes after ${previous})`);
  }
  return { version: 1, surfaces };
}

/** True for test files, which never reach a bundle and need no registry entry. */
export function isTestModule(path: string): boolean {
  return /\.test\.tsx?$/.test(path);
}

function covers(entry: string, module: string): boolean {
  return entry.endsWith('/') ? module.startsWith(entry) : module === entry;
}

/**
 * Pass 1 (no build): every non-test module is covered by exactly one entry, every entry's modules
 * exist, and every marker occurs in the source of one of its modules.
 */
export function coverageFindings(registry: SurfaceRegistry, modules: readonly SourceModule[]): CoverageFinding[] {
  const findings: CoverageFinding[] = [];
  const sources = modules.filter((m) => !isTestModule(m.path));
  for (const module of [...sources].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const owners = registry.surfaces.filter((s) => s.modules.some((entry) => covers(entry, module.path))).map((s) => s.name);
    if (owners.length === 0) {
      findings.push({
        kind: 'unregistered',
        module: module.path,
        message: `src/testing/${module.path} is not registered: add it to an entry in ${REGISTRY_PATH} (see README.md)`,
      });
    } else if (owners.length > 1) {
      findings.push({
        kind: 'registered-twice',
        module: module.path,
        message: `src/testing/${module.path} is registered by more than one surface (${owners.join(', ')}): keep it in one`,
      });
    }
  }
  for (const surface of registry.surfaces) {
    const own = sources.filter((m) => surface.modules.some((entry) => covers(entry, m.path)));
    for (const entry of surface.modules) {
      if (!sources.some((m) => covers(entry, m.path))) {
        findings.push({
          kind: 'stale',
          surface: surface.name,
          module: entry,
          message: `surface ${surface.name} lists src/testing/${entry}, which does not exist: remove it from the registry`,
        });
      }
    }
    for (const marker of surface.markers) {
      if (!own.some((m) => m.source.includes(marker))) {
        findings.push({
          kind: 'marker-not-in-source',
          surface: surface.name,
          marker,
          message: `surface ${surface.name}: marker ${marker} is not in any of its modules`,
        });
      }
    }
  }
  return findings;
}

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** True when `needle` occurs in `haystack`. */
export function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  if (needle.length === 0) return true;
  const first = needle[0];
  const last = haystack.length - needle.length;
  for (let i = 0; i <= last; i++) {
    if (haystack[i] !== first) continue;
    let j = 1;
    while (j < needle.length && haystack[i + j] === needle[j]) j++;
    if (j === needle.length) return true;
  }
  return false;
}

/**
 * Pass 2 (`test`, one platform's test-variant bundle): every marker must be present, since a marker
 * that is never present proves nothing. Pass 3 (`production`): no marker may be present in any file.
 */
export function markerFindings(registry: SurfaceRegistry, files: readonly BundleFile[], mode: MarkerMode, platform = 'android'): MarkerFinding[] {
  const findings: MarkerFinding[] = [];
  for (const surface of registry.surfaces) {
    for (const marker of surface.markers) {
      const bytes = asciiBytes(marker);
      const hits = files.filter((f) => containsBytes(f.bytes, bytes));
      if (mode === 'test' && hits.length === 0) {
        findings.push({
          kind: 'missing-from-test-bundle',
          surface: surface.name,
          marker,
          message: `surface ${surface.name}: marker ${marker} is missing from the ${platform} test bundle (a marker that is never present proves nothing)`,
        });
      }
      if (mode === 'production') {
        for (const hit of hits) {
          findings.push({
            kind: 'found-in-production',
            surface: surface.name,
            marker,
            file: hit.path,
            message: `surface ${surface.name} (${surface.spec} ${surface.requirement}): marker ${marker} found in production bundle ${hit.path}`,
          });
        }
      }
    }
  }
  return findings;
}
