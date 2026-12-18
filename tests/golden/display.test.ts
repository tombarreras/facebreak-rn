// Display-text parity with the native formatter (003 FR-021 to FR-024; contracts/display-goldens.md):
// every recorded case is replayed through the classifier's rule with the case's locale messages and
// form, and compared line by line with the native lines after the two named exceptions. Every
// mismatch is collected before the test fails. Runs in the unit check (tooling project, research A-22).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { AppLocale, DisplayException, DisplayGoldenCase, ModelName, Scores } from '@facebreak/core';
import {
  CATALOGUE,
  compareDisplay,
  DISPLAY_EXCEPTIONS,
  expectedLines,
  findClassifier,
  formatMismatch,
  messagesFor,
  parseDisplayCases,
  parseDisplayOutputs,
} from '@facebreak/core';

const repoRoot = resolve(__dirname, '..', '..');
const read = (name: string): unknown => JSON.parse(readFileSync(join(repoRoot, 'golden', 'display', name), 'utf8'));
const cases = parseDisplayCases(read('cases.json')).cases;
const appLocale = (locale: DisplayGoldenCase['locale']): AppLocale => (locale === 'en-US' ? 'en' : locale);

describe('display goldens (FR-021 to FR-024)', () => {
  const touched: Record<DisplayException, number> = Object.fromEntries(DISPLAY_EXCEPTIONS.map((e) => [e, 0])) as Record<DisplayException, number>;

  it.each(CATALOGUE.map((c) => c.id))('%s matches the native formatter on every recorded case', (id) => {
    const classifier = findClassifier(CATALOGUE, id);
    if (!classifier) throw new Error(`unknown classifier ${id}`);
    const outputs = parseDisplayOutputs(read(`${id}.json`), cases).outputs;
    const own = cases.filter((c) => c.classifier === id);
    const failures: string[] = [];
    for (const [i, c] of own.entries()) {
      const output = outputs[i];
      if (!output) throw new Error(`no recorded output for ${c.id}`);
      const locale = appLocale(c.locale);
      const ctx = { messages: messagesFor(locale), locale, form: c.form };
      const averaged = new Map<ModelName, Scores>(Object.entries(c.vectors).map(([model, vector]) => [model as ModelName, Object.fromEntries(vector ?? [])]));
      const expected = expectedLines(c, output.nativeLines, ctx);
      for (const e of expected.applied) touched[e] += 1;
      let actual: readonly string[];
      try {
        actual = classifier.display(averaged, ctx);
      } catch (error) {
        actual = [`(threw ${error instanceof Error ? error.message : String(error)})`];
      }
      const difference = compareDisplay(expected.lines, actual);
      if (!difference.equal) failures.push(formatMismatch(c, difference));
    }
    if (failures.length > 0) throw new Error(`${failures.length} of ${own.length} ${id} cases differ:\n${failures.join('\n')}`);
  });

  afterAll(() => {
    // The report lists how many cases each exception touched (research §6).
    console.log(`display goldens: exceptions applied ${DISPLAY_EXCEPTIONS.map((e) => `${e}=${touched[e]}`).join(', ')}`);
  });
});
