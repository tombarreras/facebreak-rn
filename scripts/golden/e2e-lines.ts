// `npm run golden:e2e-lines [-- --check]` (003 research A-13, A-20; contracts/test-launch.md): the
// exact first lines the Maestro flows may assert. For each classifier, the e2e-stable fixtures of its
// model (the `golden:e2e-fixtures` rule) are rendered with the core rule on every reference set's
// recorded pipeline scores; a first line is reported only when it is identical in every set
// (default, x86_64, ios). When only the percentages differ between sets, the line's text up to its
// first " (" is reported instead (`exact: false`, research A-25): the flows assert that the result
// contains it. Classifiers without either are pattern-only. Spanish: a female and a male
// GenderModel2 fixture with a clear margin (research A-31), and the feminine line of a gendered
// classifier on the female fixture (Character when it has such a fixture, else Emotions). Writes
// e2e/flows/expected-lines.json (deterministic); `--check` fails when the committed file is stale.
// Still mode (004): the still flows' lines, computed from the fixture's full upright image as the one
// frame (one run, no averaging), see `stillLines`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { AppLocale, ClassifierDefinition, LocaleTag, FixtureManifest, GenderForm, ModelName, ReferenceFile, Scores } from '@facebreak/core';
import { CATALOGUE, e2eFixtures, findClassifier, isGenderedLocale, genderFormOf, keepTopLabels, messagesFor, topLabelMargin, toScoreVector } from '@facebreak/core';

import { readGoldenFiles } from '../verify/checks/golden-inputs.ts';

export const EXPECTED_LINES_PATH = ['e2e', 'flows', 'expected-lines.json'];

/** A first line, or its text before the first " (" when the percentages differ between sets. */
export interface StableLine {
  readonly text: string;
  readonly exact: boolean;
}

export type ClassifierLine =
  | { readonly fixture: string; readonly en: StableLine; readonly es?: { readonly feminine: StableLine; readonly masculine: StableLine } }
  | { readonly patternOnly: true; readonly reason: string };

export interface SpanishFixture {
  readonly fixture: string;
  /** The Gender result's first line in es (its own output picks the form). */
  readonly gender: StableLine;
  /** A gendered classifier's first line in es with the fixture's form (female fixture only). */
  readonly feminine?: { readonly classifier: string; readonly line: StableLine };
}

/**
 * The GenderModel2 top-label margin a Spanish fixture needs in every reference set (research A-31).
 * The live screen detects faces in fast mode (native parity) while the references use accurate-mode
 * stills, so the live box differs a little; a Female 0.55 to 0.71 fixture read as Male 57 % live.
 */
export const SPANISH_FORM_MARGIN = 0.5;

/** The gendered classifiers tried, in order, for the feminine line on the female fixture. */
const FEMININE_LINE_CLASSIFIERS = ['character', 'emotions'] as const;

/** A still flow's first line for one classifier and fixture (004 still mode). */
export type StillLine =
  | { readonly classifier: string; readonly fixture: string; readonly en: StableLine }
  | { readonly classifier: string; readonly fixture: string; readonly patternOnly: true; readonly reason: string };

/**
 * The classifier and fixture each still flow opens (004 contracts/test-launch.md): `still-capture`
 * takes `emotions/pipeline-03`, `still-gallery` and `still-survival` `age/pipeline-04`,
 * `still-reclassify` `hair-color/pipeline-01`.
 */
export interface StillFlowLine {
  readonly flow: string;
  readonly classifier: string;
  readonly fixture: string;
  /** Why the flow asserts only the line's pattern, when the references cannot predict its label. */
  readonly patternOnly?: string;
}

/**
 * EmotionsModel1600 is not predictable on the still screen (research A-CI-2): on the CI emulator the
 * view render of emotions/pipeline-01 read Sad (references: Angry 76 %) and of emotions/pipeline-03
 * Silly (references: Happy 63 %). The spec asks only for a two-line Emotions result.
 */
const EMOTIONS_STILL_REASON = 'the still frame is a view render, and EmotionsModel1600 labels it differently from the reference input';

export const STILL_FLOW_LINES: readonly StillFlowLine[] = [
  { flow: 'still-capture', classifier: 'emotions', fixture: 'emotions/pipeline-03', patternOnly: EMOTIONS_STILL_REASON },
  { flow: 'still-gallery', classifier: 'age', fixture: 'age/pipeline-04' },
  { flow: 'still-reclassify', classifier: 'hair-color', fixture: 'hair-color/pipeline-01' },
];

export interface ExpectedLines {
  readonly version: 1;
  readonly generatedBy: string;
  readonly classifiers: Readonly<Record<string, ClassifierLine>>;
  readonly spanish: { readonly female: SpanishFixture; readonly male: SpanishFixture };
  /** Keyed by flow name. */
  readonly still: Readonly<Record<string, StillLine>>;
  /** 008 (contracts/test-launch.md): the locale flows' Age and Emotions lines, keyed by tag. */
  readonly locales: Readonly<Record<string, LocaleLines>>;
}

/** One classifier's first line in a locale flow, on the fixture the en parity flow uses. */
export interface LocaleLine {
  readonly fixture: string;
  readonly line: StableLine;
}

export interface LocaleLines {
  readonly age?: LocaleLine;
  /** Emotions on the clear-Female fixture: the feminine wording in a gendered locale (US6). */
  readonly emotions?: LocaleLine;
}

/** 008: the locales with a Maestro flow asserting result lines (ja US1, ar US2, it US6). */
export const LOCALE_FLOW_TAGS: readonly LocaleTag[] = ['ja', 'ar', 'it'];

type Sets = readonly (readonly ReferenceFile[])[];

function scoresIn(set: readonly ReferenceFile[], model: ModelName, fixture: string): Scores | undefined {
  const row = set.find((r) => r.model === model && r.level === 'pipeline')?.outputs.find((o) => o.fixtureId === fixture);
  return row?.faceFound ? row.scores : undefined;
}

/** The classifier's first line for one set's scores, as the live pipeline renders a single frame. */
function firstLine(classifier: ClassifierDefinition, scores: Scores, locale: AppLocale, form: GenderForm): string | undefined {
  const model = classifier.models[0]?.model;
  if (!model) return undefined;
  const kept = classifier.topLabels !== undefined ? keepTopLabels(scores, classifier.topLabels) : scores;
  const averaged = new Map<ModelName, Scores>([[model, Object.fromEntries(Object.entries(kept).map(([l, s]) => [l, Math.fround(s)]))]]);
  return classifier.display(averaged, { messages: messagesFor(locale), locale, form })[0];
}

const prefixOf = (line: string) => {
  const bracket = line.indexOf(' (');
  return bracket > 0 ? line.slice(0, bracket + 2) : undefined;
};

/** The same line in every set; else the same text before " (" in every set; else undefined. */
function stableLine(
  classifier: ClassifierDefinition,
  sets: Sets,
  fixture: string,
  locale: AppLocale,
  form: GenderForm | ((set: readonly ReferenceFile[]) => GenderForm | undefined),
): StableLine | undefined {
  const model = classifier.models[0]?.model;
  if (!model) return undefined;
  const lines = sets.map((set) => {
    const scores = scoresIn(set, model, fixture);
    const f = typeof form === 'function' ? form(set) : form;
    return scores && f ? firstLine(classifier, scores, locale, f) : undefined;
  });
  const [first] = lines;
  if (first === undefined || lines.some((l) => l === undefined)) return undefined;
  if (lines.every((l) => l === first)) return { text: first, exact: true };
  const prefixes = lines.map((l) => prefixOf(l ?? ''));
  const [prefix] = prefixes;
  return prefix !== undefined && prefixes.every((p) => p === prefix) ? { text: prefix, exact: false } : undefined;
}

/** Own-folder fixtures first (e.g. gender/… for Gender), then the rest, each group in manifest order. */
function preferred(classifier: ClassifierDefinition, manifest: FixtureManifest, sets: Sets): string[] {
  const model = classifier.models[0]?.model;
  if (!model) return [];
  const ids = e2eFixtures(manifest, sets, model);
  return [...ids.filter((id) => id.startsWith(`${classifier.id}/`)), ...ids.filter((id) => !id.startsWith(`${classifier.id}/`))];
}

const genderFormIn = (fixture: string) => (set: readonly ReferenceFile[]) => {
  const scores = scoresIn(set, 'GenderModel2', fixture);
  return scores ? genderFormOf(toScoreVector('GenderModel2', scores)) : undefined;
};

/**
 * Still mode: the still screen classifies the fixture's whole upright image once, with a fresh
 * averaging window (classifyStill), which is how the pipeline references were recorded, so the line
 * is the single-frame line of those scores. The screen's frame is the image resampled to the view, so
 * a percentage can move by a point: a line with " (" is reported as its prefix (exact: false).
 */
export function stillLines(sets: Sets, flows: readonly StillFlowLine[] = STILL_FLOW_LINES): Record<string, StillLine> {
  const out: Record<string, StillLine> = {};
  for (const { flow, classifier: id, fixture, patternOnly } of flows) {
    const classifier = findClassifier(CATALOGUE, id);
    if (!classifier) throw new Error(`the catalogue has no ${id} classifier`);
    if (patternOnly !== undefined) {
      out[flow] = { classifier: id, fixture, patternOnly: true, reason: patternOnly };
      continue;
    }
    const line = stableLine(classifier, sets, fixture, 'en', 'masculine');
    const prefix = line && prefixOf(line.text);
    out[flow] =
      line === undefined
        ? { classifier: id, fixture, patternOnly: true, reason: 'the first line differs between reference sets' }
        : { classifier: id, fixture, en: prefix !== undefined ? { text: prefix, exact: false } : line };
  }
  return out;
}

/**
 * 008 locale flows: Age on its parity fixture and Emotions on the Spanish female fixture, rendered in
 * the locale (feminine where the locale is gendered and every set reads the face as Female). A line
 * whose percentages differ between sets is reported as its text before " (".
 */
export function localeLines(sets: Sets, tags: readonly LocaleTag[], fixtures: { readonly age: string; readonly emotions: string }): Record<string, LocaleLines> {
  const out: Record<string, LocaleLines> = {};
  const age = findClassifier(CATALOGUE, 'age');
  const emotions = findClassifier(CATALOGUE, 'emotions');
  if (!age || !emotions) throw new Error('the catalogue has no Age or Emotions classifier');
  for (const tag of tags) {
    const ageLine = stableLine(age, sets, fixtures.age, tag, 'masculine');
    const form = isGenderedLocale(tag) ? genderFormIn(fixtures.emotions) : 'masculine';
    const emotionsLine = stableLine(emotions, sets, fixtures.emotions, tag, form);
    out[tag] = {
      ...(ageLine ? { age: { fixture: fixtures.age, line: ageLine } } : {}),
      ...(emotionsLine ? { emotions: { fixture: fixtures.emotions, line: emotionsLine } } : {}),
    };
  }
  return out;
}

export function expectedLines(manifest: FixtureManifest, sets: Sets): ExpectedLines {
  const classifiers: Record<string, ClassifierLine> = {};
  for (const classifier of CATALOGUE) {
    if (classifier.models.length > 1) {
      classifiers[classifier.id] = { patternOnly: true, reason: 'no fixture has references for all four feature models (research A-13)' };
      continue;
    }
    let chosen: ClassifierLine | undefined;
    for (const fixture of preferred(classifier, manifest, sets)) {
      const en = stableLine(classifier, sets, fixture, 'en', 'masculine');
      if (en === undefined) continue;
      if (!classifier.gendered) {
        chosen = { fixture, en };
        break;
      }
      const feminine = stableLine(classifier, sets, fixture, 'es', 'feminine');
      const masculine = stableLine(classifier, sets, fixture, 'es', 'masculine');
      if (feminine !== undefined && masculine !== undefined) {
        chosen = { fixture, en, es: { feminine, masculine } };
        break;
      }
    }
    classifiers[classifier.id] = chosen ?? { patternOnly: true, reason: 'no e2e-stable fixture with the same first line in every reference set (research A-13)' };
  }

  // Spanish (US6): GenderModel2 fixtures with a clear margin in every set (research A-31); the female
  // one must also give a stable feminine line for a gendered classifier (Character first).
  const gender = findClassifier(CATALOGUE, 'gender');
  if (!gender) throw new Error('the catalogue has no Gender classifier');
  const genderFixtures = e2eFixtures(manifest, sets, 'GenderModel2').filter((fixture) =>
    sets.every((set) => {
      const scores = scoresIn(set, 'GenderModel2', fixture);
      return scores === undefined || topLabelMargin({ scores }) > SPANISH_FORM_MARGIN;
    }),
  );
  // Only the worded label is asserted ("Femenina (", contracts/test-launch.md): the live percentage
  // can differ from the stills' by a point or two (research A-31).
  const candidate = (want: GenderForm, fixture: string): StableLine | undefined => {
    const forms = sets.map((set) => genderFormIn(fixture)(set));
    const line = forms.every((f) => f === want) ? stableLine(gender, sets, fixture, 'es', want) : undefined;
    const prefix = line && prefixOf(line.text);
    return prefix === undefined ? undefined : { text: prefix, exact: false };
  };
  const male = genderFixtures.map((fixture) => ({ fixture, gender: candidate('masculine', fixture) })).find((c) => c.gender !== undefined);
  let female: SpanishFixture | undefined;
  for (const id of FEMININE_LINE_CLASSIFIERS) {
    const classifier = findClassifier(CATALOGUE, id);
    if (!classifier?.gendered) throw new Error(`the catalogue has no gendered ${id} classifier`);
    for (const fixture of genderFixtures) {
      const genderLine = candidate('feminine', fixture);
      const line = genderLine && stableLine(classifier, sets, fixture, 'es', 'feminine');
      if (genderLine && line) {
        female = { fixture, gender: genderLine, feminine: { classifier: id, line } };
        break;
      }
    }
    if (female) break;
  }
  if (!female) throw new Error('no clear feminine GenderModel2 fixture with a stable gendered classifier line');
  if (!male?.gender) throw new Error('no clear masculine GenderModel2 fixture');
  const ageEntry = classifiers.age;
  if (!ageEntry || !('fixture' in ageEntry)) throw new Error('Age has no e2e-stable fixture');
  const ageFixture = ageEntry.fixture;
  return {
    version: 1,
    generatedBy: 'npm run golden:e2e-lines',
    classifiers,
    spanish: { female, male: { fixture: male.fixture, gender: male.gender } },
    still: stillLines(sets),
    locales: localeLines(sets, LOCALE_FLOW_TAGS, { age: ageFixture, emotions: female.fixture }),
  };
}

export function expectedLinesText(repoRoot: string): string {
  const inputs = readGoldenFiles(repoRoot);
  const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
  return `${JSON.stringify(expectedLines(inputs.manifest, sets), null, 2)}\n`;
}

export function runE2eLines(repoRoot: string, check: boolean, log: (line: string) => void = console.log): number {
  const path = join(repoRoot, ...EXPECTED_LINES_PATH);
  const text = expectedLinesText(repoRoot);
  if (check) {
    const current = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== text) {
      log(`golden:e2e-lines: ${EXPECTED_LINES_PATH.join('/')} is stale; run npm run golden:e2e-lines`);
      return 1;
    }
    log(`golden:e2e-lines: ${EXPECTED_LINES_PATH.join('/')} is up to date`);
    return 0;
  }
  writeFileSync(path, text);
  log(`golden:e2e-lines: wrote ${EXPECTED_LINES_PATH.join('/')}`);
  return 0;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  process.exitCode = runE2eLines(repoRoot, values.check === true);
}
