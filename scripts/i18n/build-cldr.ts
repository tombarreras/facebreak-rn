// `npm run i18n:cldr` (008 research §6, A-19; contracts/import-and-records.md § Commands): writes
// packages/core/src/i18n/cldr-data.ts from the pinned devDependencies cldr-core and
// cldr-numbers-full: for every shipped locale its default numbering system's digits, symbols,
// percent and decimal patterns and minimum grouping digits, and for every shipped language the CLDR
// cardinal plural rules. Deterministic; exits 2 when CLDR lacks a shipped locale or language.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { shippedLocaleTags } from './native-map.ts';

const requireHere = createRequire(import.meta.url);

export interface CldrNumberData {
  readonly numberingSystem: string;
  readonly digits: string;
  readonly decimal: string;
  readonly group: string;
  readonly percentSign: string;
  readonly minusSign: string;
  readonly percentPattern: string;
  readonly decimalPattern: string;
  readonly minimumGroupingDigits: number;
}

export class MissingCldrDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingCldrDataError';
  }
}

/**
 * The CLDR locale id holding a shipped tag's number data: the tag itself, or its language when CLDR
 * has no folder for the tag (`en-US` is CLDR's root English `en`; `zh-Hans` is `zh`).
 */
export function cldrLocaleOf(tag: string): string {
  if (tag === 'zh-Hans') return 'zh';
  if (existsSync(join(packageDir('cldr-numbers-full'), 'main', tag))) return tag;
  return languageOf(tag);
}

/** The CLDR language of a tag (plural rules key): `ar-EG` → `ar`, `zh-Hant` → `zh`. */
export function languageOf(tag: string): string {
  return tag.split('-')[0] ?? tag;
}

function packageDir(name: string): string {
  return dirname(requireHere.resolve(`${name}/package.json`));
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function cldrVersion(): string {
  const pkg = readJson(join(packageDir('cldr-core'), 'package.json')) as { version: string };
  return pkg.version;
}

interface RawNumbers {
  readonly defaultNumberingSystem: string;
  readonly minimumGroupingDigits: string;
  readonly [key: string]: unknown;
}

export function numberDataOf(tag: string): CldrNumberData {
  const id = cldrLocaleOf(tag);
  let file: { main: Record<string, { numbers: RawNumbers }> };
  try {
    file = readJson(join(packageDir('cldr-numbers-full'), 'main', id, 'numbers.json')) as typeof file;
  } catch {
    throw new MissingCldrDataError(`CLDR has no number data for ${tag} (${id})`);
  }
  const numbers = file.main[id]?.numbers;
  if (!numbers) throw new MissingCldrDataError(`CLDR number data for ${id} is empty`);
  const system = numbers.defaultNumberingSystem;
  const systems = (readJson(join(packageDir('cldr-core'), 'supplemental', 'numberingSystems.json')) as { supplemental: { numberingSystems: Record<string, { _digits?: string }> } }).supplemental.numberingSystems;
  const digits = systems[system]?._digits;
  if (!digits || [...digits].length !== 10) throw new MissingCldrDataError(`numbering system ${system} of ${id} has no digits`);
  const symbols = numbers[`symbols-numberSystem-${system}`] as Record<string, string> | undefined;
  const percent = numbers[`percentFormats-numberSystem-${system}`] as { standard?: string } | undefined;
  const decimal = numbers[`decimalFormats-numberSystem-${system}`] as { standard?: string } | undefined;
  if (!symbols || !percent?.standard || !decimal?.standard) throw new MissingCldrDataError(`CLDR number data for ${id} lacks ${system} symbols or patterns`);
  return {
    numberingSystem: system,
    digits,
    decimal: symbols.decimal ?? '.',
    group: symbols.group ?? ',',
    percentSign: symbols.percentSign ?? '%',
    minusSign: symbols.minusSign ?? '-',
    percentPattern: percent.standard,
    decimalPattern: decimal.standard,
    minimumGroupingDigits: Number(numbers.minimumGroupingDigits),
  };
}

export function pluralRulesOf(language: string): Record<string, string> {
  const all = (readJson(join(packageDir('cldr-core'), 'supplemental', 'plurals.json')) as { supplemental: { 'plurals-type-cardinal': Record<string, Record<string, string>> } }).supplemental['plurals-type-cardinal'];
  const rules = all[language];
  if (!rules) throw new MissingCldrDataError(`CLDR has no plural rules for ${language}`);
  const out: Record<string, string> = {};
  for (const category of ['zero', 'one', 'two', 'few', 'many', 'other']) {
    const rule = rules[`pluralRule-count-${category}`];
    if (rule !== undefined) out[category] = rule.trim();
  }
  return out;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The TypeScript source of cldr-data.ts for the given shipped tags. Throws MissingCldrDataError. */
export function renderCldrData(tags: readonly string[]): string {
  const version = cldrVersion();
  const sortedTags = [...new Set(tags)].sort(compare);
  const languages = [...new Set(sortedTags.map(languageOf))].sort(compare);
  const lines = [
    `// CLDR ${version} number formats and plural rules for every shipped locale (008 research §6).`,
    '// Generated by `npm run i18n:cldr` from the pinned cldr-core and cldr-numbers-full; do not edit by hand.',
    '',
    'export interface NumberData {',
    '  readonly numberingSystem: string;',
    '  /** The ten digits 0-9 of the default numbering system. */',
    '  readonly digits: string;',
    '  readonly decimal: string;',
    '  readonly group: string;',
    '  readonly percentSign: string;',
    '  readonly minusSign: string;',
    '  readonly percentPattern: string;',
    '  readonly decimalPattern: string;',
    '  readonly minimumGroupingDigits: number;',
    '}',
    '',
    `export const CLDR_VERSION = ${JSON.stringify(version)};`,
    '',
    'export const NUMBER_DATA: Readonly<Record<string, NumberData>> = {',
  ];
  for (const tag of sortedTags) {
    const data = numberDataOf(tag);
    lines.push(`  ${JSON.stringify(tag)}: {`);
    for (const [key, value] of Object.entries(data)) lines.push(`    ${key}: ${JSON.stringify(value)},`);
    lines.push('  },');
  }
  lines.push('};', '', 'export const PLURAL_RULES: Readonly<Record<string, Readonly<Partial<Record<"zero" | "one" | "two" | "few" | "many" | "other", string>>>>> = {');
  for (const language of languages) {
    lines.push(`  ${JSON.stringify(language)}: {`);
    for (const [category, rule] of Object.entries(pluralRulesOf(language))) lines.push(`    ${category}: ${JSON.stringify(rule)},`);
    lines.push('  },');
  }
  lines.push('};');
  // Escape invisible formatting characters so reviewers can see them in the committed file.
  return `${lines.join('\n')}\n`.replace(/[\u200e\u200f\u061c\u00a0\u202f\u2068\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export const CLDR_DATA_PATH = ['packages', 'core', 'src', 'i18n', 'cldr-data.ts'];

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  try {
    const source = renderCldrData(shippedLocaleTags());
    writeFileSync(join(repoRoot, ...CLDR_DATA_PATH), source);
    console.log(`i18n:cldr: wrote ${CLDR_DATA_PATH.join('/')}`);
  } catch (error) {
    if (error instanceof MissingCldrDataError) {
      console.error(`i18n:cldr: ${error.message}`);
      process.exit(2);
    }
    throw error;
  }
}
