// The display golden cases (003 research §6; contracts/display-goldens.md): one deterministic list
// that feeds both the native recorder and the replay suite, so the two cannot drift.
//  - model cases: one per 001 model-level reference output;
//  - pipeline cases: one per default-set pipeline reference row with a face;
//  - synthetic cases: every Appendix A branch, threshold boundary (the float32 at, just above and just
//    below each constant) and table entry, plus ties, all-zero vectors and seeded random vectors.
// Every case is in en-US, and in es with both forms for gendered classifiers (masculine otherwise).
import { CATALOGUE } from '../classifiers/catalogue.ts';
import type { ClassifierDefinition, ClassifierId } from '../classifiers/definition.ts';
import type { GenderForm } from '../classifiers/rules/common.ts';
import { FACE_SHAPE_WEIGHTS } from '../classifiers/rules/face-shape.ts';
import { PAIR_GROUPS, PRIMARY_NAMES } from '../classifiers/rules/hair-color-tables.ts';
import { COMPOUNDS } from '../classifiers/rules/hair-style-compounds.ts';
import { MODEL_LABELS } from '../models/labels.ts';
import type { ModelName } from '../models/model-names.ts';
import type { DisplayGoldenCase, DisplayLocale, DisplaySource, DisplayVector } from './display-schema.ts';
import { compareCases, DISPLAY_LOCALES, formatFloat32 } from './display-schema.ts';
import type { ReferenceFile } from './schemas.ts';

export interface DisplayCaseInputs {
  /** 001 model-level reference files. */
  readonly model: readonly ReferenceFile[];
  /** The default set's pipeline reference files. */
  readonly pipeline: readonly ReferenceFile[];
  /** Locales to generate; default en-US and es (008 adds more, research A-6). */
  readonly locales?: readonly DisplayLocale[];
}

type Given = Readonly<Record<string, number>>;
/** A case before locales and forms: sparse scores per model (missing labels are 0). */
interface CaseSeed {
  readonly classifier: ClassifierDefinition;
  readonly source: DisplaySource;
  readonly name: string;
  readonly fixtureId?: string;
  readonly given: Readonly<Partial<Record<ModelName, Given>>>;
}

const f32 = (x: number) => formatFloat32(Math.fround(x));

/** The neutral vectors of research A-12: nothing kept by Physical Features. */
const NEUTRAL: Readonly<Partial<Record<ModelName, Given>>> = {
  HeadwearModel3: { Clear: 1 },
  EyebrowsModel: { 'Medium Eyebrows': 1 },
  JawModel5: { Clear: 1 },
  FeaturesFaceModel5: { Clear: 1 },
};

function classifierOf(model: ModelName): ClassifierDefinition {
  const found = CATALOGUE.find((c) => c.models.some((m) => m.model === model));
  if (!found) throw new Error(`no classifier uses ${model}`);
  return found;
}

/** Full vectors in model label order (Emotions: its top labels, highest first, stable). */
function vectorsOf(classifier: ClassifierDefinition, given: CaseSeed['given']): Partial<Record<ModelName, DisplayVector>> {
  const vectors: Partial<Record<ModelName, DisplayVector>> = {};
  for (const { model } of classifier.models) {
    const scores = given[model] ?? NEUTRAL[model] ?? {};
    for (const label of Object.keys(scores)) if (!MODEL_LABELS[model].includes(label)) throw new Error(`${classifier.id}: ${model} has no label ${label}`);
    let vector: [string, number][] = MODEL_LABELS[model].map((label) => [label, f32(scores[label] ?? 0)]);
    if (classifier.topLabels !== undefined) {
      // Native sorts descending (stable, so ties keep label order) and takes the top labels.
      vector = vector
        .map((entry, i) => ({ entry, i }))
        .sort((a, b) => (Math.fround(b.entry[1]) - Math.fround(a.entry[1])) || a.i - b.i)
        .slice(0, classifier.topLabels)
        .map((x) => x.entry);
    }
    vectors[model] = vector;
  }
  return vectors;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Seeded pseudo-random numbers (mulberry32), so the case list is deterministic. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The float32 at a constant and its two float32 neighbours (below, at, above). */
function around(c: number): [string, number][] {
  const at = Math.fround(c);
  const buffer = new Float32Array(1);
  const bits = new Int32Array(buffer.buffer);
  buffer[0] = at;
  const base = bits[0] ?? 0;
  bits[0] = base - 1;
  const below = buffer[0] ?? at;
  bits[0] = base + 1;
  const above = buffer[0] ?? at;
  return [
    ['below', below],
    ['at', at],
    ['above', above],
  ];
}

const AGE_SAMPLE = ['1', '2', '5', '8', '10', '15', '20', '30', '42', '50', '64', '65', '80', '99', '100'];

const label = (n: number) => String(n).replace('.', '_');

// --- synthetic seeds per classifier --------------------------------------------------------------

function commonSeeds(c: ClassifierDefinition, seed: number, count: number): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  const add = (name: string, given: CaseSeed['given']) => seeds.push({ classifier: c, source: 'synthetic', name, given });
  const models = c.models.map((m) => m.model);
  // All-zero vectors (D6 territory) and, per label, a vector with that label alone (A.10 names).
  add('all-zero', Object.fromEntries(models.map((m) => [m, {}])));
  for (const model of models) {
    const prefix = models.length > 1 ? `${slug(model)}-` : '';
    // Age has 101 numeric labels and no A.10 names: a spread of ages keeps the file small.
    const only = model === 'AgeModel5' ? AGE_SAMPLE : MODEL_LABELS[model];
    for (const l of only) add(`${prefix}only-${slug(l)}`, { [model]: { [l]: 1 } });
    const [a, b] = MODEL_LABELS[model];
    if (a !== undefined && b !== undefined) add(`${prefix}tie-first-two`, { [model]: { [a]: 0.5, [b]: 0.5 } });
  }
  // Seeded random vectors: a few non-zero labels per model, normalized to 1.
  const next = random(seed);
  for (let i = 0; i < count; i++) {
    const given: Partial<Record<ModelName, Given>> = {};
    for (const model of models) {
      const labels = MODEL_LABELS[model];
      const picks = 1 + Math.floor(next() * Math.min(5, labels.length));
      const scores: Record<string, number> = {};
      for (let k = 0; k < picks; k++) {
        const l = labels[Math.floor(next() * labels.length)] ?? labels[0] ?? '';
        scores[l] = (scores[l] ?? 0) + next();
      }
      const total = Object.values(scores).reduce((s, v) => s + v, 0);
      for (const l of Object.keys(scores)) scores[l] = (scores[l] ?? 0) / total;
      given[model] = scores;
    }
    add(`random-${String(i + 1).padStart(2, '0')}`, given);
  }
  return seeds;
}

function ageSeeds(c: ClassifierDefinition): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  for (const [a, b, w] of [
    ['30', '40', 0.5],
    ['8', '9', 0.6],
    ['1', '100', 0.5],
    ['25', '26', 0.34],
  ] as const) {
    seeds.push({ classifier: c, source: 'synthetic', name: `spread-${a}-${b}-${label(w)}`, given: { AgeModel5: { [a]: w, [b]: 1 - w } } });
  }
  return seeds;
}

function ancestrySeeds(c: ClassifierDefinition): CaseSeed[] {
  const [a = '', b = '', d = ''] = MODEL_LABELS.AncestryModel9;
  const seeds: CaseSeed[] = [];
  for (const [where, s] of around(0.0625)) seeds.push({ classifier: c, source: 'synthetic', name: `keep-0_0625-${where}`, given: { AncestryModel9: { [a]: s, [b]: 0.6, [d]: 0.4 - s } } });
  seeds.push({ classifier: c, source: 'synthetic', name: 'all-below-0_0625', given: { AncestryModel9: Object.fromEntries(MODEL_LABELS.AncestryModel9.map((l) => [l, 1 / 17])) } });
  return seeds;
}

function characterSeeds(c: ClassifierDefinition, model: ModelName): CaseSeed[] {
  const [a = '', b = '', d = ''] = MODEL_LABELS[model];
  const seeds: CaseSeed[] = [];
  for (const constant of [0.04, 0.01]) {
    for (const [where, s] of around(constant)) {
      seeds.push({ classifier: c, source: 'synthetic', name: `keep-${label(constant)}-${where}`, given: { [model]: { [a]: s, [b]: 0.7, [d]: 0.3 - s } } });
    }
  }
  return seeds;
}

function emotionsSeeds(c: ClassifierDefinition): CaseSeed[] {
  return [
    { classifier: c, source: 'synthetic', name: 'top-two-happy-silly', given: { EmotionsModel1600: { Happy: 0.5, Silly: 0.3, Sad: 0.2 } } },
    { classifier: c, source: 'synthetic', name: 'top-two-tie-third', given: { EmotionsModel1600: { Angry: 0.4, Stern: 0.3, Serious: 0.3 } } },
  ];
}

function genderSeeds(c: ClassifierDefinition): CaseSeed[] {
  return [0.25, 0.5, 0.501, 0.75, 0.995].map((female) => ({ classifier: c, source: 'synthetic' as const, name: `female-${label(female)}`, given: { GenderModel2: { Female: female, Male: 1 - female } } }));
}

function eyeColorSeeds(c: ClassifierDefinition): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  const add = (name: string, scores: Given) => seeds.push({ classifier: c, source: 'synthetic', name, given: { EyeColorModel3: scores } });
  for (const [where, s] of around(0.5)) add(`closed-0_5-${where}`, { 'Closed Eyes': s, 'Brown Eyes': 1 - s });
  add('closed-second', { 'Brown Eyes': 0.6, 'Closed Eyes': 0.3, 'Blue Eyes': 0.1 });
  add('one-colour', { 'Green Eyes': 0.9, 'Grey Eyes': 0.05 });
  add('brown-then-blue', { 'Brown Eyes': 0.55, 'Blue Eyes': 0.45 });
  add('blue-then-brown', { 'Blue Eyes': 0.55, 'Brown Eyes': 0.45 });
  add('green-grey', { 'Green Eyes': 0.55, 'Grey Eyes': 0.45 });
  add('three-colours', { 'Blue Eyes': 0.4, 'Green Eyes': 0.35, 'Grey Eyes': 0.25 });
  add('four-colours', { 'Blue Eyes': 0.3, 'Green Eyes': 0.25, 'Grey Eyes': 0.25, 'Brown Eyes': 0.2 });
  // The 0.85 × total stop, both ways.
  for (const [where, s] of around(0.85)) add(`stop-0_85-${where}`, { 'Blue Eyes': s, 'Green Eyes': (1 - s) / 2, 'Grey Eyes': (1 - s) / 2 });
  return seeds;
}

function faceShapeSeeds(c: ClassifierDefinition): CaseSeed[] {
  const labels = MODEL_LABELS.FaceShapeModel1000d;
  const seeds: CaseSeed[] = [];
  // Raw scores that give a chosen weighted share (rescaled after weighting).
  const fromShares = (shares: Record<string, number>): Given => {
    const raw: Record<string, number> = {};
    for (const [l, share] of Object.entries(shares)) raw[l] = share / (FACE_SHAPE_WEIGHTS[l] ?? 1);
    const total = Object.values(raw).reduce((s, v) => s + v, 0);
    for (const l of Object.keys(raw)) raw[l] = (raw[l] ?? 0) / total;
    return raw;
  };
  const add = (name: string, shares: Record<string, number>) => seeds.push({ classifier: c, source: 'synthetic', name, given: { FaceShapeModel1000d: fromShares(shares) } });
  const [a = '', b = '', d = '', e = '', g = '', h = '', k = ''] = labels;
  for (const boundary of [0.4, 0.3, 0.2, 0.14, 0.07]) {
    for (const delta of [-0.0005, 0, 0.0005]) {
      const s = boundary + delta;
      const rest = (1 - s) / 6;
      add(`group-${label(boundary)}-${delta < 0 ? 'below' : delta > 0 ? 'above' : 'at'}`, { [a]: s, [b]: rest, [d]: rest, [e]: rest, [g]: rest, [h]: rest, [k]: rest });
    }
  }
  // Promotions: gaps just under and over 0.03 at each group edge.
  for (const [upper, lower] of [
    [0.41, 0.385],
    [0.41, 0.375],
    [0.305, 0.28],
    [0.305, 0.27],
    [0.205, 0.18],
    [0.205, 0.17],
    [0.145, 0.12],
    [0.145, 0.11],
  ] as const) {
    const rest = (1 - upper - lower) / 5;
    add(`promote-${label(upper)}-${label(lower)}`, { [a]: upper, [b]: lower, [d]: rest, [e]: rest, [g]: rest, [h]: rest, [k]: rest });
  }
  add('very-strong-only', { [a]: 0.9, [b]: 0.02, [d]: 0.02, [e]: 0.02, [g]: 0.02, [h]: 0.01, [k]: 0.01 });
  add('slight-only', { [a]: 0.19, [b]: 0.18, [d]: 0.17, [e]: 0.16, [g]: 0.15, [h]: 0.08, [k]: 0.07 });
  return seeds;
}

function hairColorSeeds(c: ClassifierDefinition): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  const names = new Set<string>();
  // A.7.2 lists some pairs from both colours' groups: each vector once.
  const add = (name: string, scores: Given) => {
    if (names.has(name)) return;
    names.add(name);
    seeds.push({ classifier: c, source: 'synthetic', name, given: { HairColorModel8: scores } });
  };
  for (const [where, s] of around(0.5)) add(`bald-0_5-${where}`, { Bald: s, Brown: 1 - s });
  for (const [where, s] of around(0.1)) add(`keep-0_1-${where}`, { Black: 0.8, Brown: s, Red: 0.2 - s });
  for (const colour of MODEL_LABELS.HairColorModel8) if (colour !== 'Bald') add(`solo-${slug(colour)}`, { [colour]: 0.9 });
  // A.7.1: primary with a prominent secondary.
  for (const [primary, partners] of PRIMARY_NAMES) for (const [secondary] of partners) add(`a71-${slug(primary)}-${slug(secondary)}`, { [primary]: 0.62, [secondary]: 0.38 });
  add('a71-hint-green-blue', { Green: 0.62, Blue: 0.38 });
  // A.7.2: two dominant colours, both orders.
  for (const group of PAIR_GROUPS) {
    for (const partner of group.partners) {
      for (const colour of partner.colours) {
        add(`a72-${slug(group.colour)}-${slug(colour)}`, { [group.colour]: 0.55, [colour]: 0.45 });
        add(`a72-${slug(colour)}-${slug(group.colour)}`, { [colour]: 0.55, [group.colour]: 0.45 });
      }
    }
  }
  add('a72-and-blond-black', { Blond: 0.55, Black: 0.45 });
  add('three-dominant', { Black: 0.34, Brown: 0.33, Red: 0.33 });
  add('rest-touch-trace', { Brown: 0.5, Black: 0.2, Red: 0.15, Blond: 0.15 });
  // The 1.5× and 2× predicates, both sides.
  for (const [name, top, second] of [
    ['one-dominant-2x-at', 0.6, 0.3],
    ['one-dominant-2x-below', 0.59, 0.3],
    ['second-prominent-1_5x-at', 0.6, 0.4],
    ['second-prominent-1_5x-above', 0.61, 0.39],
  ] as const) {
    add(name, { Black: top, Brown: second, Red: 1 - top - second });
  }
  return seeds;
}

function hairStyleSeeds(c: ClassifierDefinition): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  const modelLabel = (style: string) => (style === 'Hairless' ? 'Bald' : style);
  const add = (name: string, scores: Given) => seeds.push({ classifier: c, source: 'synthetic', name, given: { HairStyleModel4: scores } });
  for (const [first, seconds] of COMPOUNDS) for (const [second] of seconds) add(`a81-${slug(modelLabel(first))}-${slug(modelLabel(second))}`, { [modelLabel(first)]: 0.6, [modelLabel(second)]: 0.3 });
  add('a81-absent-hair-bun-bob', { 'Hair Bun': 0.6, Bob: 0.3 });
  for (const [where, s] of around(0.05)) add(`keep-0_05-${where}`, { Long: 0.9, Curly: s });
  for (const [where, s] of around(0.1)) add(`main-0_1-${where}`, { Long: 0.7, Curly: s, Braids: 0.06 });
  add('main-and-hints', { Long: 0.4, Curly: 0.3, Braids: 0.15, Mohawk: 0.08, Afro: 0.07 });
  return seeds;
}

function physicalFeaturesSeeds(c: ClassifierDefinition): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  const add = (name: string, given: CaseSeed['given']) => seeds.push({ classifier: c, source: 'synthetic', name, given });
  for (const [where, s] of around(0.2)) add(`headwear-0_2-${where}`, { HeadwearModel3: { Hat: s, Clear: 1 - s } });
  for (const [where, s] of around(0.35)) add(`eyebrows-0_35-${where}`, { EyebrowsModel: { 'Thick Eyebrows': s, 'Medium Eyebrows': 1 - s } });
  for (const [where, s] of around(0.08)) add(`jaw-0_08-${where}`, { JawModel5: { Beard: s, Clear: 1 - s } });
  for (const [where, s] of around(0.25)) add(`face-0_25-${where}`, { FeaturesFaceModel5: { Glasses: s, Clear: 1 - s } });
  add('eyebrows-thick-and-thin', { EyebrowsModel: { 'Thick Eyebrows': 0.45, 'Thin Eyebrows': 0.4, 'Medium Eyebrows': 0.15 } });
  add('combined', {
    HeadwearModel3: { Hat: 0.6, Clear: 0.4 },
    EyebrowsModel: { 'Thin Eyebrows': 0.5, 'Medium Eyebrows': 0.5 },
    JawModel5: { Beard: 0.3, Stubble: 0.3, Clear: 0.4 },
    FeaturesFaceModel5: { Glasses: 0.9, Clear: 0.1 },
  });
  add('tie-across-models', { HeadwearModel3: { Hat: 0.5, Clear: 0.5 }, JawModel5: { Beard: 0.5, Clear: 0.5 }, FeaturesFaceModel5: { Glasses: 0.5, Clear: 0.5 } });
  return seeds;
}

const SPECIFIC: Readonly<Record<ClassifierId, (c: ClassifierDefinition) => CaseSeed[]>> = {
  ancestry: ancestrySeeds,
  age: ageSeeds,
  character: (c) => characterSeeds(c, 'CharacterModel4'),
  'character-flaws': (c) => characterSeeds(c, 'CharacterFlawsModel3'),
  emotions: emotionsSeeds,
  'eye-color': eyeColorSeeds,
  'face-shape': faceShapeSeeds,
  gender: genderSeeds,
  'hair-color': hairColorSeeds,
  'hair-style': hairStyleSeeds,
  'physical-features': physicalFeaturesSeeds,
};

// --- reference seeds -----------------------------------------------------------------------------

function referenceSeeds(files: readonly ReferenceFile[], source: 'model' | 'pipeline'): CaseSeed[] {
  const seeds: CaseSeed[] = [];
  for (const file of files) {
    const classifier = classifierOf(file.model);
    for (const row of file.outputs) {
      if (!row.faceFound || Object.keys(row.scores).length === 0) continue;
      seeds.push({ classifier, source, name: slug(row.fixtureId), fixtureId: row.fixtureId, given: { [file.model]: row.scores } });
    }
  }
  return seeds;
}

/** The case list, sorted by id, locale, form (deterministic). */
export function displayGoldenCases(inputs: DisplayCaseInputs): DisplayGoldenCase[] {
  const locales = inputs.locales ?? DISPLAY_LOCALES;
  const seeds: CaseSeed[] = [...referenceSeeds(inputs.model, 'model'), ...referenceSeeds(inputs.pipeline, 'pipeline')];
  for (const [index, classifier] of CATALOGUE.entries()) {
    seeds.push(...commonSeeds(classifier, 1000 + index, classifier.id === 'face-shape' || classifier.id === 'hair-color' ? 40 : 15));
    seeds.push(...SPECIFIC[classifier.id as ClassifierId](classifier));
  }
  const cases: DisplayGoldenCase[] = [];
  const ids = new Set<string>();
  for (const seed of seeds) {
    const id = `${seed.classifier.id}/${seed.source}/${seed.name}`;
    if (ids.has(id)) throw new Error(`duplicate display case ID ${id}`);
    ids.add(id);
    const vectors = vectorsOf(seed.classifier, seed.given);
    for (const locale of locales) {
      const forms: GenderForm[] = locale !== 'en-US' && seed.classifier.gendered ? ['feminine', 'masculine'] : ['masculine'];
      for (const form of forms) {
        cases.push({
          id,
          classifier: seed.classifier.id as ClassifierId,
          source: seed.source,
          ...(seed.fixtureId !== undefined ? { fixtureId: seed.fixtureId } : {}),
          locale,
          form,
          vectors,
        });
      }
    }
  }
  return cases.sort(compareCases);
}
