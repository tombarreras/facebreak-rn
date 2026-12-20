// Generates the bundled licence list src/licenses/licenses.generated.json (007 contracts/licenses-build.md
// § Script; FR-050 to FR-054, research A-19 to A-22, A-31). Gitignored; `prepare` writes the js-only
// list so Jest and `expo start` work, and the native builds overwrite it before the bundle step.
//
//   node scripts/licenses/generate.ts --platform js-only
//   node scripts/licenses/generate.ts --platform android --maven-report <maven-deps.json>
//   node scripts/licenses/generate.ts --platform ios --pods-acknowledgements <plist> --podfile-lock <Podfile.lock>
//
// Any component without an identifiable licence and text, and any asset or model without exactly
// one attribution, exits 1 naming every offender (FR-053).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { AttributionRecord, KnownLicences, LicenceEntry, LicenceList, LicencePlatform, MavenInput, NpmPackageInput, PodInput } from '@facebreak/core';
import { ATTRIBUTIONS_FILE, attributionEntries, buildLicenceList, checkAttributionCoverage, LicenceError, mavenEntries, npmEntries, podEntries } from '@facebreak/core';

export const OUTPUT_FILE = 'src/licenses/licenses.generated.json';
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

interface LockPackage {
  version?: string;
  dev?: boolean;
  link?: boolean;
  optional?: boolean;
  devOptional?: boolean;
}

interface KnownLicencesFile {
  byUrl: Record<string, { licence: string; spdx?: string; text?: string }>;
  byName: Record<string, string>;
}

const posix = (path: string) => path.split(sep).join('/');

/** SPDX texts from <dir>/texts/*.txt and the URL and name maps from <dir>/known-licenses.json. */
export function loadKnownLicences(dir: string = SCRIPT_DIR): KnownLicences {
  const spdxTexts: Record<string, string> = {};
  const textsDir = join(dir, 'texts');
  for (const name of readdirSync(textsDir)) {
    if (name.endsWith('.txt')) spdxTexts[name.slice(0, -4)] = readFileSync(join(textsDir, name), 'utf8');
  }
  const file = JSON.parse(readFileSync(join(dir, 'known-licenses.json'), 'utf8')) as KnownLicencesFile;
  const byUrl: Record<string, { licence: string; text: string }> = {};
  for (const [url, value] of Object.entries(file.byUrl)) {
    const text = value.text ?? (value.spdx ? spdxTexts[value.spdx] : undefined);
    if (text === undefined) throw new Error(`known-licenses.json: ${url} has neither text nor a known spdx text`);
    byUrl[url] = { licence: value.licence, text };
  }
  return { spdxTexts, byUrl, byName: file.byName };
}

const LICENCE_FILE = /^(licen[cs]e|copying|unlicense)([.-].*)?$/i;

function licenceField(pkg: Record<string, unknown>): string | null {
  const { license, licenses } = pkg as { license?: unknown; licenses?: unknown };
  if (typeof license === 'string') return license;
  if (license && typeof license === 'object' && typeof (license as { type?: unknown }).type === 'string') return (license as { type: string }).type;
  if (Array.isArray(licenses)) {
    const types = licenses.map((l: unknown) => (typeof l === 'string' ? l : typeof (l as { type?: unknown })?.type === 'string' ? (l as { type: string }).type : null)).filter((t): t is string => t !== null);
    if (types.length === 1) return types[0] ?? null;
    if (types.length > 1) return `(${types.join(' OR ')})`;
  }
  return null;
}

function homepage(pkg: Record<string, unknown>): string | null {
  if (typeof pkg.homepage === 'string' && /^https?:\/\//.test(pkg.homepage)) return pkg.homepage;
  const repo = pkg.repository;
  const url = typeof repo === 'string' ? repo : repo && typeof repo === 'object' ? (repo as { url?: unknown }).url : undefined;
  if (typeof url !== 'string') return null;
  const cleaned = url.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '').replace(/^ssh:\/\/git@github\.com/, 'https://github.com').replace(/^git@github\.com:/, 'https://github.com/');
  if (/^github:/.test(cleaned)) return `https://github.com/${cleaned.slice(7)}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(cleaned)) return `https://github.com/${cleaned}`;
  return /^https?:\/\//.test(cleaned) ? cleaned : null;
}

/**
 * Every production package in the root package-lock.json (A-19): `packages` entries without
 * `dev: true`, not links, not first-party (`packages/*`, `modules/*`). An optional package that is
 * not installed on this machine (another platform's binary) is skipped.
 */
export function readNpmInputs(root: string): NpmPackageInput[] {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, LockPackage> };
  const inputs: NpmPackageInput[] = [];
  const missing: string[] = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === '' || entry.dev === true || entry.link === true) continue;
    if (!path.startsWith('node_modules/') && !path.includes('/node_modules/')) continue;
    if (path.startsWith('packages/') || path.startsWith('modules/')) continue;
    const dir = join(root, ...path.split('/'));
    const manifestPath = join(dir, 'package.json');
    if (!existsSync(manifestPath)) {
      if (entry.optional === true || entry.devOptional === true) continue;
      missing.push(path);
      continue;
    }
    const pkg = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    const name = typeof pkg.name === 'string' ? pkg.name : path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const version = typeof pkg.version === 'string' ? pkg.version : (entry.version ?? '0.0.0');
    const field = licenceField(pkg);
    const seeFile = field?.match(/^SEE LICEN[CS]E IN (.+)$/i)?.[1]?.trim();
    let text: string | null = null;
    if (seeFile && existsSync(join(dir, seeFile))) text = readFileSync(join(dir, seeFile), 'utf8');
    if (text === null) {
      const file = readdirSync(dir)
        .filter((f) => LICENCE_FILE.test(f))
        .sort()
        .find((f) => statSync(join(dir, f)).isFile());
      if (file) text = readFileSync(join(dir, file), 'utf8');
    }
    inputs.push({ name, version, licenseField: field, licenseFileText: text, homepage: homepage(pkg) });
  }
  if (missing.length > 0) throw new LicenceError(missing, 'package in package-lock.json is not installed; run npm ci');
  return inputs;
}

/** The Gradle task's report (scripts/licenses/android-licenses.gradle). */
export function readMavenReport(path: string): MavenInput[] {
  const report = JSON.parse(readFileSync(path, 'utf8')) as { components: { group: string; artifact: string; version: string; licenses: { name: string | null; url: string | null }[] }[] };
  return report.components.map((c) => ({ group: c.group, artifact: c.artifact, version: c.version, pomLicenses: c.licenses }));
}

function unescapeXml(text: string): string {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replaceAll('&amp;', '&');
}

/** CocoaPods' acknowledgements plist: PreferenceSpecifiers dicts with Title, FooterText and License. */
export function parsePodAcknowledgements(plist: string): { title: string; license: string | null; text: string | null }[] {
  const out: { title: string; license: string | null; text: string | null }[] = [];
  for (const dict of plist.match(/<dict>[\s\S]*?<\/dict>/g) ?? []) {
    const fields: Record<string, string> = {};
    for (const match of dict.matchAll(/<key>([^<]+)<\/key>\s*<string>([\s\S]*?)<\/string>/g)) fields[match[1] ?? ''] = unescapeXml(match[2] ?? '');
    for (const match of dict.matchAll(/<key>([^<]+)<\/key>\s*<string\/>/g)) fields[match[1] ?? ''] = '';
    const title = fields.Title;
    // The first entry is the "Acknowledgements" header and the last the "Generated by CocoaPods" footer.
    if (title === undefined || title === '' || title === 'Acknowledgements' || fields.License === undefined) continue;
    out.push({ title, license: fields.License === '' ? null : fields.License, text: fields.FooterText ?? null });
  }
  return out;
}

/** Pod versions from Podfile.lock's PODS section (`  - Name (1.2.3)` and subspecs `Name/Sub`). */
export function parsePodfileLock(text: string): Record<string, string> {
  const versions: Record<string, string> = {};
  const pods = text.split(/\r?\n(?=\S)/).find((block) => block.startsWith('PODS:')) ?? '';
  for (const match of pods.matchAll(/^ {2}- "?([^\s/"(]+)(?:\/[^\s"(]+)? \(([^)]+)\)/gm)) {
    const name = match[1] ?? '';
    if (!(name in versions)) versions[name] = (match[2] ?? '').replace(/^= /, '');
  }
  return versions;
}

/** Pods with an empty acknowledgement but a known SPDX type get that licence's text (A-20, A-36). */
export function podInputs(acknowledgements: ReturnType<typeof parsePodAcknowledgements>, versions: Record<string, string>, known: KnownLicences): PodInput[] {
  return acknowledgements.map((ack) => {
    const spdx = ack.license ? (known.byName[ack.license] ?? (known.spdxTexts[ack.license] ? ack.license : undefined)) : undefined;
    const text = ack.text && ack.text.trim() !== '' ? ack.text : spdx ? (known.spdxTexts[spdx] ?? null) : null;
    return { name: ack.title, version: versions[ack.title] ?? 'unknown', licenseType: ack.license, text };
  });
}

/** Every file under assets/, repo-relative with forward slashes. */
export function listAssetFiles(root: string): string[] {
  const base = join(root, 'assets');
  if (!existsSync(base)) return [];
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(posix(relative(root, path)));
    }
  };
  walk(base);
  return out;
}

export function readModelNames(root: string): string[] {
  const path = join(root, 'golden', 'models.lock.json');
  if (!existsSync(path)) return [];
  return (JSON.parse(readFileSync(path, 'utf8')) as { models: { name: string }[] }).models.map((m) => m.name);
}

export function readAttributions(root: string): AttributionRecord[] {
  return JSON.parse(readFileSync(join(root, ...ATTRIBUTIONS_FILE.split('/')), 'utf8')) as AttributionRecord[];
}

/** Attribution coverage as a list of problems (empty when every file and model has one record). */
export function attributionProblems(root: string, records: readonly AttributionRecord[]): string[] {
  const coverage = checkAttributionCoverage(records, listAssetFiles(root), readModelNames(root));
  return [
    ...coverage.missing.map((item) => `${item}: no attribution in ${ATTRIBUTIONS_FILE}`),
    ...coverage.ambiguous.map((item) => `${item}: more than one attribution in ${ATTRIBUTIONS_FILE}`),
    ...coverage.unused.map((id) => `${id}: attribution matches no file or model`),
  ];
}

export interface GenerateOptions {
  readonly root: string;
  readonly platform: LicencePlatform;
  readonly mavenReport?: string;
  readonly podsAcknowledgements?: string;
  readonly podfileLock?: string;
  readonly knownDir?: string;
}

export function generateLicenceList(options: GenerateOptions): LicenceList {
  const { root, platform } = options;
  const known = loadKnownLicences(options.knownDir ?? SCRIPT_DIR);
  const records = readAttributions(root);
  const problems = attributionProblems(root, records);
  if (problems.length > 0) throw new LicenceError(problems, 'attribution coverage');
  const parts: LicenceEntry[][] = [attributionEntries(records), npmEntries(readNpmInputs(root), known)];
  const generatedFrom = [ATTRIBUTIONS_FILE, 'golden/models.lock.json', 'package-lock.json'];
  if (platform === 'android') {
    if (!options.mavenReport) throw new Error('--maven-report is required for --platform android');
    parts.push(mavenEntries(readMavenReport(options.mavenReport), known));
    generatedFrom.push(posix(relative(root, resolve(options.mavenReport))));
  } else if (platform === 'ios') {
    if (!options.podsAcknowledgements || !options.podfileLock) throw new Error('--pods-acknowledgements and --podfile-lock are required for --platform ios');
    const acknowledgements = parsePodAcknowledgements(readFileSync(options.podsAcknowledgements, 'utf8'));
    const versions = parsePodfileLock(readFileSync(options.podfileLock, 'utf8'));
    parts.push(podEntries(podInputs(acknowledgements, versions, known), known));
    generatedFrom.push(posix(relative(root, resolve(options.podsAcknowledgements))), posix(relative(root, resolve(options.podfileLock))));
  }
  return buildLicenceList(platform, parts, generatedFrom);
}

export function writeLicenceList(root: string, list: LicenceList, out = join(root, ...OUTPUT_FILE.split('/'))): string {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(list)}\n`);
  return out;
}

const PLATFORMS: readonly LicencePlatform[] = ['js-only', 'android', 'ios'];

export function main(argv: readonly string[], defaultRoot: string): number {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      platform: { type: 'string', default: 'js-only' },
      'maven-report': { type: 'string' },
      'pods-acknowledgements': { type: 'string' },
      'podfile-lock': { type: 'string' },
      root: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const platform = values.platform as LicencePlatform;
  if (!PLATFORMS.includes(platform)) {
    console.error(`licenses: --platform must be one of ${PLATFORMS.join(', ')}`);
    return 1;
  }
  const root = resolve(values.root ?? defaultRoot);
  try {
    const list = generateLicenceList({
      root,
      platform,
      ...(values['maven-report'] ? { mavenReport: resolve(values['maven-report']) } : {}),
      ...(values['pods-acknowledgements'] ? { podsAcknowledgements: resolve(values['pods-acknowledgements']) } : {}),
      ...(values['podfile-lock'] ? { podfileLock: resolve(values['podfile-lock']) } : {}),
    });
    const out = writeLicenceList(root, list, values.out ? resolve(values.out) : undefined);
    console.log(`licenses: ${list.entries.length} entries (${platform}) written to ${posix(relative(root, out))}`);
    return 0;
  } catch (error) {
    if (error instanceof LicenceError) {
      console.error(error.message);
      for (const component of error.components) console.error(`  - ${component}`);
    } else {
      console.error(error instanceof Error ? error.message : String(error));
    }
    return 1;
  }
}

if (import.meta.main) {
  process.exit(main(process.argv.slice(2), resolve(SCRIPT_DIR, '..', '..')));
}
