// Display-text golden files (003 contracts/display-goldens.md; data-model.md DisplayGoldenCase):
// `golden/display/cases.json` (the recorder's input, generated) and `golden/display/<classifierId>.json`
// (the native formatter's lines, recorded). Scores are float32 values stored as the shortest decimal
// that maps back to the same float32 (research §6), so boundary cases replay exactly.
import { CATALOGUE } from '../classifiers/catalogue.ts';
import type { ClassifierId } from '../classifiers/definition.ts';
import { findClassifier } from '../classifiers/definition.ts';
import type { GenderForm } from '../classifiers/rules/common.ts';
import { MODEL_LABELS } from '../models/labels.ts';
import type { ModelName } from '../models/model-names.ts';
import { isModelName } from '../models/model-names.ts';
import { GoldenFormatError } from './schemas.ts';

/** The locales the goldens are recorded in (FR-021); `en-US` is the app's `en`. */
export type DisplayLocale = 'en-US' | 'es';
export const DISPLAY_LOCALES: readonly DisplayLocale[] = ['en-US', 'es'];
export type DisplaySource = 'model' | 'pipeline' | 'synthetic';
/** `[label, score]` pairs in model label order (Emotions: the two labels native keeps, highest first). */
export type DisplayVector = readonly (readonly [string, number])[];

export interface DisplayGoldenCase {
  readonly id: string;
  readonly classifier: ClassifierId;
  readonly source: DisplaySource;
  readonly fixtureId?: string;
  readonly locale: DisplayLocale;
  readonly form: GenderForm;
  readonly vectors: Readonly<Partial<Record<ModelName, DisplayVector>>>;
}

export interface DisplayCasesFile {
  readonly version: 1;
  readonly generatedFrom: { readonly modelsLockSha256: string; readonly references: string };
  readonly cases: readonly DisplayGoldenCase[];
}

export interface DisplayOutput {
  readonly id: string;
  readonly locale: DisplayLocale;
  readonly form: GenderForm;
  readonly nativeLines: readonly string[];
}

export interface DisplayOutputsFile {
  readonly version: 1;
  readonly classifier: ClassifierId;
  readonly recordedAt: string;
  readonly recorder: string;
  readonly native: { readonly repo: string; readonly commit: string };
  readonly jdk: string;
  readonly outputs: readonly DisplayOutput[];
}

export const DISPLAY_REFERENCES = 'golden/references/{model,pipeline}';
export const DISPLAY_RECORDER = 'tools/golden-recorder/DisplayGoldenRecorderTest.kt';

/** The shortest decimal that `Math.fround` maps back to `f` (Kotlin `Float.toString` style), as a number. */
export function formatFloat32(f: number): number {
  const value = Math.fround(f);
  if (!Number.isFinite(value)) throw new RangeError(`not a finite float32: ${f}`);
  if (value === 0) return 0;
  for (let digits = 1; digits <= 9; digits++) {
    const candidate = Number(value.toPrecision(digits));
    if (Math.fround(candidate) === value) return candidate;
  }
  return value;
}

/** True when `x` is how formatFloat32 stores some float32 (rejects non-float32 and longer decimals). */
export function isStoredFloat32(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && formatFloat32(x) === x;
}

const CLASSIFIER_IDS = CATALOGUE.map((c) => c.id);
const compareStrings = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Case order: id, then locale, then form (contracts/display-goldens.md). */
export function compareCases(a: Pick<DisplayGoldenCase, 'id' | 'locale' | 'form'>, b: Pick<DisplayGoldenCase, 'id' | 'locale' | 'form'>): number {
  return compareStrings(a.id, b.id) || compareStrings(a.locale, b.locale) || compareStrings(a.form, b.form);
}

const caseKey = (c: Pick<DisplayGoldenCase, 'id' | 'locale' | 'form'>) => `${c.id}\u0000${c.locale}\u0000${c.form}`;

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

function vectorProblems(model: ModelName, vector: unknown, at: string, emotions: boolean): string[] {
  if (!Array.isArray(vector)) return [`${at} must be a list of [label, score] pairs`];
  const p: string[] = [];
  const labels = MODEL_LABELS[model];
  const pairs: [string, number][] = [];
  for (const [i, pair] of vector.entries()) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') {
      p.push(`${at}[${i}] must be [label, score]`);
      continue;
    }
    if (!isStoredFloat32(pair[1])) p.push(`${at}[${i}] score ${JSON.stringify(pair[1])} is not a float32 stored as its shortest decimal`);
    pairs.push([pair[0], Number(pair[1])]);
  }
  if (p.length > 0) return p;
  if (emotions) {
    const known = pairs.every(([label]) => labels.includes(label));
    const distinct = new Set(pairs.map(([label]) => label)).size === pairs.length;
    const ordered = pairs.every(([label, score], i) => {
      if (i === 0) return true;
      const [prevLabel, prevScore] = pairs[i - 1] as [string, number];
      return prevScore > score || (prevScore === score && labels.indexOf(prevLabel) < labels.indexOf(label));
    });
    if (pairs.length !== 2 || !known || !distinct || !ordered) p.push(`${at} must hold the top two ${model} labels, highest first`);
  } else if (pairs.length !== labels.length || pairs.some(([label], i) => label !== labels[i])) {
    p.push(`${at} must list every ${model} label in model label order`);
  }
  return p;
}

function caseProblems(value: unknown, at: string): string[] {
  if (!isRecord(value)) return [`${at} must be an object`];
  const p: string[] = [];
  const allowed = new Set(['id', 'classifier', 'source', 'fixtureId', 'locale', 'form', 'vectors']);
  for (const key of Object.keys(value)) if (!allowed.has(key)) p.push(`${at} has an unknown key ${JSON.stringify(key)}`);
  const classifier = typeof value.classifier === 'string' ? findClassifier(CATALOGUE, value.classifier) : undefined;
  if (!classifier) p.push(`${at}.classifier must be one of ${CLASSIFIER_IDS.join(', ')}`);
  if (value.source !== 'model' && value.source !== 'pipeline' && value.source !== 'synthetic') p.push(`${at}.source must be model, pipeline or synthetic`);
  if (typeof value.id !== 'string' || !value.id.startsWith(`${String(value.classifier)}/${String(value.source)}/`) || value.id.split('/').length !== 3 || value.id.endsWith('/')) {
    p.push(`${at}.id must be <classifierId>/<source>/<name> (got ${JSON.stringify(value.id)})`);
  }
  if (value.source === 'synthetic' ? value.fixtureId !== undefined : typeof value.fixtureId !== 'string') {
    p.push(`${at}.fixtureId is required for model and pipeline cases only`);
  }
  if (value.locale !== 'en-US' && value.locale !== 'es') p.push(`${at}.locale must be en-US or es`);
  if (value.form !== 'masculine' && value.form !== 'feminine') p.push(`${at}.form must be masculine or feminine`);
  else if (value.form === 'feminine' && (value.locale !== 'es' || (classifier && !classifier.gendered))) {
    p.push(`${at}.form feminine is only for gendered classifiers in es`);
  }
  if (!isRecord(value.vectors)) p.push(`${at}.vectors must be an object`);
  else if (classifier) {
    const expected = classifier.models.map((m) => m.model);
    const keys = Object.keys(value.vectors);
    if (keys.length !== expected.length || keys.some((k, i) => k !== expected[i])) p.push(`${at}.vectors must have exactly ${expected.join(', ')}`);
    for (const key of keys) if (isModelName(key)) p.push(...vectorProblems(key, value.vectors[key], `${at}.vectors.${key}`, classifier.topLabels !== undefined));
  }
  return p;
}

/** Parses and checks `golden/display/cases.json`. */
export function parseDisplayCases(value: unknown): DisplayCasesFile {
  const p: string[] = [];
  if (!isRecord(value)) throw new GoldenFormatError('display cases', ['must be an object']);
  for (const key of Object.keys(value)) if (!['version', 'generatedFrom', 'cases'].includes(key)) p.push(`unknown key ${JSON.stringify(key)}`);
  if (value.version !== 1) p.push('version must be 1');
  const from = value.generatedFrom;
  if (!isRecord(from) || typeof from.modelsLockSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(from.modelsLockSha256) || from.references !== DISPLAY_REFERENCES) {
    p.push(`generatedFrom must be { modelsLockSha256: <64 hex>, references: "${DISPLAY_REFERENCES}" }`);
  }
  if (!Array.isArray(value.cases)) p.push('cases must be a list');
  else {
    const cases = value.cases as unknown[];
    for (const [i, c] of cases.entries()) p.push(...caseProblems(c, `cases[${i}]`));
    if (p.length === 0) {
      const typed = cases as DisplayGoldenCase[];
      const seen = new Set<string>();
      for (const [i, c] of typed.entries()) {
        if (seen.has(caseKey(c))) p.push(`cases[${i}] repeats (${c.id}, ${c.locale}, ${c.form})`);
        seen.add(caseKey(c));
        const previous = typed[i - 1];
        if (previous && compareCases(previous, c) > 0) p.push(`cases must be sorted by id, locale, form (cases[${i}] ${c.id})`);
      }
    }
  }
  if (p.length > 0) throw new GoldenFormatError('display cases', p);
  return value as unknown as DisplayCasesFile;
}

/** Parses `golden/display/<classifierId>.json` and checks it holds one output per case of that classifier, same order. */
export function parseDisplayOutputs(value: unknown, cases?: readonly DisplayGoldenCase[]): DisplayOutputsFile {
  const p: string[] = [];
  if (!isRecord(value)) throw new GoldenFormatError('display outputs', ['must be an object']);
  const allowed = ['version', 'classifier', 'recordedAt', 'recorder', 'native', 'jdk', 'outputs'];
  for (const key of Object.keys(value)) if (!allowed.includes(key)) p.push(`unknown key ${JSON.stringify(key)}`);
  if (value.version !== 1) p.push('version must be 1');
  if (typeof value.classifier !== 'string' || !CLASSIFIER_IDS.includes(value.classifier)) p.push('classifier must be a catalogue ID');
  if (typeof value.recordedAt !== 'string' || Number.isNaN(Date.parse(value.recordedAt))) p.push('recordedAt must be an ISO timestamp');
  if (value.recorder !== DISPLAY_RECORDER) p.push(`recorder must be ${DISPLAY_RECORDER}`);
  const native = value.native;
  if (!isRecord(native) || typeof native.repo !== 'string' || typeof native.commit !== 'string' || !/^[0-9a-f]{40}$/.test(native.commit)) {
    p.push('native must be { repo, commit: <40 hex> }');
  }
  if (typeof value.jdk !== 'string' || value.jdk.trim() === '') p.push('jdk is required');
  if (!Array.isArray(value.outputs)) p.push('outputs must be a list');
  else {
    for (const [i, o] of (value.outputs as unknown[]).entries()) {
      if (!isRecord(o)) {
        p.push(`outputs[${i}] must be an object`);
        continue;
      }
      for (const key of Object.keys(o)) if (!['id', 'locale', 'form', 'nativeLines'].includes(key)) p.push(`outputs[${i}] has an unknown key ${JSON.stringify(key)}`);
      if (typeof o.id !== 'string') p.push(`outputs[${i}].id is required`);
      if (o.locale !== 'en-US' && o.locale !== 'es') p.push(`outputs[${i}].locale must be en-US or es`);
      if (o.form !== 'masculine' && o.form !== 'feminine') p.push(`outputs[${i}].form must be masculine or feminine`);
      if (!Array.isArray(o.nativeLines) || !o.nativeLines.every((l) => typeof l === 'string')) p.push(`outputs[${i}].nativeLines must be a list of strings`);
    }
    if (p.length === 0 && cases) {
      const own = cases.filter((c) => c.classifier === value.classifier);
      const outputs = value.outputs as DisplayOutput[];
      if (outputs.length !== own.length) p.push(`outputs has ${outputs.length} entries but cases.json has ${own.length} ${String(value.classifier)} cases`);
      for (const [i, c] of own.entries()) {
        const o = outputs[i];
        if (o && caseKey(o) !== caseKey(c)) {
          p.push(`outputs[${i}] is (${o.id}, ${o.locale}, ${o.form}) but the case is (${c.id}, ${c.locale}, ${c.form})`);
          break;
        }
      }
    }
  }
  if (p.length > 0) throw new GoldenFormatError('display outputs', p);
  return value as unknown as DisplayOutputsFile;
}

// --- canonical serialization ------------------------------------------------------------------

function canonicalCase(c: DisplayGoldenCase) {
  const vectors: Record<string, [string, number][]> = {};
  for (const [model, vector] of Object.entries(c.vectors)) vectors[model] = (vector ?? []).map(([label, score]) => [label, formatFloat32(score)]);
  return {
    id: c.id,
    classifier: c.classifier,
    source: c.source,
    ...(c.fixtureId !== undefined ? { fixtureId: c.fixtureId } : {}),
    locale: c.locale,
    form: c.form,
    vectors,
  };
}

/** JSON with 2-space indent, `[label, score]` pairs and string lists of one item on one line, trailing newline. */
function render(value: unknown): string {
  const json = JSON.stringify(value, null, 2);
  // Collapse ["label", score] pairs onto one line for reviewable diffs.
  return `${json.replace(/\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+(-?[0-9.e+-]+)\n\s+\]/g, '[$1, $2]')}\n`;
}

export function serializeDisplayCases(file: DisplayCasesFile): string {
  const cases = [...file.cases].sort(compareCases).map(canonicalCase);
  return render({ version: 1, generatedFrom: { modelsLockSha256: file.generatedFrom.modelsLockSha256, references: file.generatedFrom.references }, cases });
}

export function serializeDisplayOutputs(file: DisplayOutputsFile): string {
  return render({
    version: 1,
    classifier: file.classifier,
    recordedAt: file.recordedAt,
    recorder: file.recorder,
    native: { repo: file.native.repo, commit: file.native.commit },
    jdk: file.jdk,
    outputs: file.outputs.map((o) => ({ id: o.id, locale: o.locale, form: o.form, nativeLines: [...o.nativeLines] })),
  });
}
