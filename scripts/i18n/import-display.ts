// `npm run i18n:import-display -- --native <facebreak checkout>` (003 research §7, contracts/strings.md
// § Tables): imports every native string the display rules use from res/values/strings.xml (English)
// and res/values-es/strings.xml (Spanish) into packages/core/src/i18n/en-results.ts and es-results.ts.
// The native checkout is only read. Android escapes and XML entities are decoded exactly as aapt
// does, so the tables hold the text the native app shows, byte for byte.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** Native classifier name resources → `classifier.<id>` keys (FR-002). */
export const CLASSIFIER_NAME_KEYS: Readonly<Record<string, string>> = {
  classifier_detect_ancestry: 'classifier.ancestry',
  classifier_detect_age: 'classifier.age',
  classifier_character: 'classifier.character',
  classifier_character_flaws: 'classifier.character-flaws',
  classifier_emotions: 'classifier.emotions',
  classifier_eye_color: 'classifier.eye-color',
  classifier_face_shape: 'classifier.face-shape',
  classifier_gender: 'classifier.gender',
  classifier_hair_color: 'classifier.hair-color',
  classifier_hair_style: 'classifier.hair-style',
  classifier_physical_features: 'classifier.physical-features',
};

/** The message key of a native resource name. */
export function messageKeyOf(name: string): string {
  return CLASSIFIER_NAME_KEYS[name] ?? `result.${name}`;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes XML character and entity references. */
export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, ref: string) => {
    if (ref.startsWith('#x')) return String.fromCodePoint(Number.parseInt(ref.slice(2), 16));
    if (ref.startsWith('#')) return String.fromCodePoint(Number.parseInt(ref.slice(1), 10));
    const value = ENTITIES[ref];
    if (value === undefined) throw new Error(`unknown XML entity ${whole}`);
    return value;
  });
}

/**
 * The text of an Android string resource after aapt: double quotes delimit verbatim runs (the
 * quotes are removed); outside them, runs of whitespace become one space and leading and trailing
 * whitespace is dropped; backslash escapes \n \t \' \" \\ \@ \? \uXXXX are decoded.
 */
export function decodeAndroidString(raw: string): string {
  const text = decodeXmlEntities(raw);
  let out = '';
  let quoted = false;
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === '\\') {
      const next = text.charAt(i + 1);
      let decoded: string;
      if (next === 'n') decoded = '\n';
      else if (next === 't') decoded = '\t';
      else if (next === 'u') {
        const hex = text.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error(`bad \\u escape in "${raw}"`);
        decoded = String.fromCharCode(Number.parseInt(hex, 16));
        i += 4;
      } else if (next === '') throw new Error(`trailing backslash in "${raw}"`);
      else decoded = next;
      i += 1;
      if (pendingSpace && out.length > 0) out += ' ';
      pendingSpace = false;
      out += decoded;
      continue;
    }
    if (c === '"') {
      if (pendingSpace && out.length > 0) out += ' ';
      pendingSpace = false;
      quoted = !quoted;
      continue;
    }
    if (quoted) {
      out += c;
      continue;
    }
    if (/\s/.test(c)) {
      pendingSpace = true;
      continue;
    }
    if (pendingSpace && out.length > 0) out += ' ';
    pendingSpace = false;
    out += c;
  }
  if (quoted) throw new Error(`unbalanced quotes in "${raw}"`);
  // Unquoted leading whitespace is never written and a trailing run stays pending, so both are dropped.
  return out;
}

/** name → decoded text of every <string> in a strings.xml file. */
export function parseStringsXml(xml: string): Map<string, string> {
  const strings = new Map<string, string>();
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, '');
  const pattern = /<string\s+([^>]*?)(\/>|>([\s\S]*?)<\/string\s*>)/g;
  for (const match of withoutComments.matchAll(pattern)) {
    const name = /name="([^"]+)"/.exec(match[1] ?? '')?.[1];
    if (!name) continue;
    const body = match[2] === '/>' ? '' : (match[3] ?? '');
    if (/<[a-zA-Z]/.test(body)) throw new Error(`string ${name} contains markup, which the import does not support`);
    strings.set(name, decodeAndroidString(body));
  }
  return strings;
}

/** Every R.string.<name> referenced in the given sources, sorted. */
export function referencedNames(sources: readonly string[]): string[] {
  const names = new Set<string>();
  for (const source of sources) for (const match of source.matchAll(/R\.string\.(\w+)/g)) names.add(match[1] ?? '');
  for (const name of Object.keys(CLASSIFIER_NAME_KEYS)) names.add(name);
  return [...names].filter((n) => n !== '').sort();
}

/** The Kotlin files whose strings the display rules use (research §7). */
export function displaySourceFiles(nativeRoot: string): string[] {
  const root = join(nativeRoot, 'app', 'src', 'main');
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir).sort()) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (entry === 'ClassifierText.kt' || entry === 'FaceClassifierProcessor.kt' || /ClassifierProcessor\.kt$/.test(entry)) files.push(path);
    }
  };
  walk(root);
  return files;
}

const compareKeys = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The TypeScript source of one table. */
export function renderTable(options: { constName: string; typeName: string; header: string; entries: Map<string, string>; typeImport?: string; partial: boolean }): string {
  const keys = [...options.entries.keys()].sort(compareKeys);
  const lines = [
    `// ${options.header}`,
    '// Generated by `npm run i18n:import-display -- --native <facebreak checkout>`; do not edit by hand.',
  ];
  if (options.typeImport) lines.push(options.typeImport);
  lines.push('');
  const type = options.partial ? `Readonly<Partial<Record<${options.typeName}, string>>>` : '';
  lines.push(options.partial ? `export const ${options.constName}: ${type} = {` : `export const ${options.constName} = {`);
  for (const key of keys) lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(options.entries.get(key))},`);
  lines.push(options.partial ? '};' : '} as const;');
  if (!options.partial) {
    lines.push('');
    lines.push(`export type ${options.typeName} = keyof typeof ${options.constName};`);
  }
  return `${lines.join('\n')}\n`;
}

export interface ImportResult {
  readonly en: string;
  readonly es: string;
  readonly names: string[];
}

/** Builds both tables from a native checkout (read only). */
export function importDisplay(nativeRoot: string, commit: string): ImportResult {
  const sources = displaySourceFiles(nativeRoot).map((f) => readFileSync(f, 'utf8'));
  if (sources.length === 0) throw new Error(`no ClassifierText.kt or *ClassifierProcessor.kt under ${join(nativeRoot, 'app', 'src', 'main')}`);
  const names = referencedNames(sources);
  const res = join(nativeRoot, 'app', 'src', 'main', 'res');
  const enAll = parseStringsXml(readFileSync(join(res, 'values', 'strings.xml'), 'utf8'));
  const esAll = parseStringsXml(readFileSync(join(res, 'values-es', 'strings.xml'), 'utf8'));
  const missing = names.filter((n) => !enAll.has(n));
  if (missing.length > 0) throw new Error(`referenced strings missing from res/values/strings.xml: ${missing.join(', ')}`);
  const en = new Map<string, string>();
  const es = new Map<string, string>();
  for (const name of names) {
    en.set(messageKeyOf(name), enAll.get(name) ?? '');
    const spanish = esAll.get(name);
    if (spanish !== undefined) es.set(messageKeyOf(name), spanish);
  }
  const from = `tombarreras/facebreak ${commit}`;
  return {
    names,
    en: renderTable({ constName: 'EN_RESULTS', typeName: 'ImportedKey', header: `English display strings from ${from} res/values/strings.xml.`, entries: en, partial: false }),
    es: renderTable({
      constName: 'ES_RESULTS',
      typeName: 'ImportedKey',
      header: `Spanish display strings from ${from} res/values-es/strings.xml.`,
      entries: es,
      typeImport: "import type { ImportedKey } from './en-results.ts';",
      partial: true,
    }),
  };
}

/** The checkout's HEAD commit. */
export function nativeCommit(nativeRoot: string): string {
  return execFileSync('git', ['-C', nativeRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { native: { type: 'string' } }, strict: true });
  if (!values.native) {
    console.error('usage: npm run i18n:import-display -- --native <facebreak checkout>');
    process.exit(2);
  }
  const nativeRoot = resolve(values.native);
  if (!existsSync(join(nativeRoot, 'app', 'src', 'main', 'res', 'values', 'strings.xml'))) {
    console.error(`${nativeRoot} is not a checkout of the native app (no app/src/main/res/values/strings.xml)`);
    process.exit(2);
  }
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const result = importDisplay(nativeRoot, nativeCommit(nativeRoot));
  const outDir = join(repoRoot, 'packages', 'core', 'src', 'i18n');
  writeFileSync(join(outDir, 'en-results.ts'), result.en);
  writeFileSync(join(outDir, 'es-results.ts'), result.es);
  console.log(`i18n:import-display: ${result.names.length} strings written to packages/core/src/i18n/en-results.ts and es-results.ts`);
}
