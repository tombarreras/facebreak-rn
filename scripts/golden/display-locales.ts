// `npm run golden:display-locales [-- --check]` (008 US6, FR-020, FR-021; 003 A-6): display goldens
// for every locale with gendered forms. The 003 display cases (golden/display/cases.json, recorded
// vectors) are rendered with the core display rules in each gendered locale, in both forms, and written
// to golden/display/locales/<tag>.json. Per classifier, the file keeps the first cases (in case order)
// whose feminine output differs from the masculine one in that locale, plus the first case whose
// output does not differ, so every file pins both the gendered wording and the shared wording without
// growing to every case. Deterministic: no timestamps, sorted, LF. `--check` fails when a committed
// file is stale or missing, or an extra file exists.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { DisplayGoldenCase, GenderForm, LocaleTag, ModelName, Scores } from '@facebreak/core';
import { CATALOGUE, findClassifier, LOCALES, messagesFor, parseDisplayCases, SHIPPED_LOCALE_TAGS } from '@facebreak/core';

export const DISPLAY_LOCALES_DIR = ['golden', 'display', 'locales'];
/** Cases per classifier whose feminine output differs from the masculine output. */
export const GENDERED_CASES_PER_CLASSIFIER = 2;

export interface DisplayLocaleOutput {
  readonly id: string;
  readonly classifier: string;
  readonly form: GenderForm;
  readonly lines: readonly string[];
}

export interface DisplayLocaleFile {
  readonly version: 1;
  readonly locale: LocaleTag;
  readonly generatedFrom: 'golden/display/cases.json';
  readonly outputs: readonly DisplayLocaleOutput[];
}

/** The locales with distinct feminine forms (LocaleDefinition.genderedForms), sorted. */
export function genderedLocaleTags(): LocaleTag[] {
  return SHIPPED_LOCALE_TAGS.filter((tag) => LOCALES[tag].genderedForms).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** One display case rendered with the core rule in `tag` and `form`. */
export function renderCase(c: DisplayGoldenCase, tag: LocaleTag, form: GenderForm): string[] {
  const classifier = findClassifier(CATALOGUE, c.classifier);
  if (!classifier) throw new Error(`unknown classifier ${c.classifier}`);
  const averaged = new Map<ModelName, Scores>(Object.entries(c.vectors).map(([model, vector]) => [model as ModelName, Object.fromEntries(vector ?? [])]));
  return [...classifier.display(averaged, { messages: messagesFor(tag), locale: tag, form })];
}

/** The golden file for one locale from the 003 cases (their en-US entries: one per case id). */
export function displayLocaleFile(cases: readonly DisplayGoldenCase[], tag: LocaleTag): DisplayLocaleFile {
  const unique = cases.filter((c) => c.locale === 'en-US');
  const outputs: DisplayLocaleOutput[] = [];
  for (const classifier of CATALOGUE.map((c) => c.id)) {
    let gendered = 0;
    let shared = 0;
    for (const c of unique.filter((x) => x.classifier === classifier)) {
      if (gendered >= GENDERED_CASES_PER_CLASSIFIER && shared >= 1) break;
      const masculine = renderCase(c, tag, 'masculine');
      const feminine = renderCase(c, tag, 'feminine');
      const differs = masculine.join('\n') !== feminine.join('\n');
      if (differs && gendered < GENDERED_CASES_PER_CLASSIFIER) {
        gendered += 1;
        outputs.push({ id: c.id, classifier, form: 'feminine', lines: feminine }, { id: c.id, classifier, form: 'masculine', lines: masculine });
      } else if (!differs && shared < 1) {
        shared += 1;
        outputs.push({ id: c.id, classifier, form: 'masculine', lines: masculine });
      }
    }
  }
  return { version: 1, locale: tag, generatedFrom: 'golden/display/cases.json', outputs };
}

export function serializeDisplayLocaleFile(file: DisplayLocaleFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Every gendered locale's file name and text. */
export function displayLocaleTexts(cases: readonly DisplayGoldenCase[]): Map<string, string> {
  return new Map(genderedLocaleTags().map((tag) => [`${tag}.json`, serializeDisplayLocaleFile(displayLocaleFile(cases, tag))]));
}

export function readDisplayCases(repoRoot: string): readonly DisplayGoldenCase[] {
  return parseDisplayCases(JSON.parse(readFileSync(join(repoRoot, 'golden', 'display', 'cases.json'), 'utf8'))).cases;
}

/** Writes (or with check, compares) golden/display/locales/*.json; returns the stale file names. */
export function run(repoRoot: string, check: boolean): string[] {
  const dir = join(repoRoot, ...DISPLAY_LOCALES_DIR);
  const texts = displayLocaleTexts(readDisplayCases(repoRoot));
  const stale: string[] = [];
  const present = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json')) : [];
  for (const name of present) {
    if (texts.has(name)) continue;
    stale.push(name);
    if (!check) rmSync(join(dir, name));
  }
  if (!check) mkdirSync(dir, { recursive: true });
  for (const [name, text] of texts) {
    const path = join(dir, name);
    const current = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current === text) continue;
    stale.push(name);
    if (!check) writeFileSync(path, text);
  }
  return stale.sort();
}

function main(): void {
  const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const stale = run(repoRoot, values.check);
  if (values.check && stale.length > 0) {
    console.error(`golden/display/locales is stale: ${stale.join(', ')} (run npm run golden:display-locales)`);
    process.exit(1);
  }
  console.log(values.check ? 'golden/display/locales is up to date' : `wrote golden/display/locales (${stale.length} changed)`);
}

if (import.meta.main) main();
