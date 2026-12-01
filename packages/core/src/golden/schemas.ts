// Types and validators for the golden file formats (contracts/golden-formats.md; data-model.md).
import type { CropMode, ModelName } from '../models/model-names.ts';
import { CROP_MODES, isModelName, MODEL_NAMES } from '../models/model-names.ts';

export type GoldenLevel = 'model' | 'pipeline';
/** Manifest levels: the two golden levels, plus still-image fixtures for 004 (009 FR-027 - FR-030). */
export type FixtureLevel = GoldenLevel | 'still';
export type GoldenPlatform = 'android' | 'ios';

export interface ModelFile {
  readonly name: ModelName;
  readonly fileName: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly cropMode: CropMode;
  readonly premium: boolean;
  readonly labels: readonly string[];
}

export interface ModelsLock {
  readonly version: 1;
  readonly source: { readonly repo: string; readonly commit: string };
  readonly models: readonly ModelFile[];
}

/** The property a still-image fixture must have (009 data-model.md Fixture.property). */
export type StillProperty =
  | { readonly orientation: number }
  | { readonly minPixels: number }
  | { readonly alpha: true }
  | { readonly undecodable: true }
  | { readonly faces: number };

export interface Fixture {
  readonly id: string;
  readonly level: FixtureLevel;
  readonly models: readonly ModelName[];
  readonly origin: { readonly folder: string; readonly fileName: string; readonly license: string };
  readonly file: string;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  /** Overrides the manifest-level approver (009 FR-022). */
  readonly approvedBy?: string | null;
  /** Pipeline only: left out of pipeline golden and the minimums, e.g. as a near-tie (009 FR-015). */
  readonly pipelineExcluded?: { readonly reason: string };
  /** Still only: the property the preflight verifies (009 FR-028). */
  readonly property?: StillProperty;
  /** Still only: what 004 uses it for. */
  readonly purpose?: string;
  /** Still only: the pipeline fixture whose private file it shares (009 A-15). */
  readonly sharesFileWith?: string;
}

export interface FixtureManifest {
  readonly version: 1;
  readonly dataset: string;
  readonly selectedAt: string;
  readonly approvedBy: string | null;
  readonly privateSource: { readonly repo: string; readonly path: string };
  readonly fixtures: readonly Fixture[];
}

/** Face census of a pipeline-level output (009 data-model.md FaceCensus). */
export interface FaceCensusFields {
  /** Faces ML Kit found on that platform. */
  readonly faceCount?: number;
  /** The largest two bounding-box areas in pixels, descending. */
  readonly faceAreas?: readonly number[];
}

export interface ReferenceOutput extends FaceCensusFields {
  readonly fixtureId: string;
  readonly inputSha256: string | null;
  readonly faceFound: boolean;
  readonly topLabels: readonly string[];
  readonly scores: Readonly<Record<string, number>>;
}

export interface ReferenceFile {
  readonly version: 1;
  readonly model: ModelName;
  readonly level: GoldenLevel;
  readonly modelSha256: string;
  readonly recordedAt: string;
  readonly recorder: string;
  readonly runtimeVersion: string;
  readonly device: string;
  readonly outputs: readonly ReferenceOutput[];
}

export interface GoldenResult extends FaceCensusFields {
  readonly fixtureId: string;
  readonly model: ModelName;
  readonly level: GoldenLevel;
  readonly modelSha256: string;
  readonly inputSha256: string | null;
  readonly faceFound: boolean;
  readonly topLabels: readonly string[];
  readonly scores: Readonly<Record<string, number>>;
  readonly durationMs: number;
}

export interface GoldenResults {
  readonly version: 1;
  readonly platform: GoldenPlatform;
  readonly appVariant: string;
  readonly runtime: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly error: string | null;
  readonly results: readonly GoldenResult[];
}

export const FIXTURE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\/(model|pipeline)-\d{2}$/;
/** Still-image fixture ids: still/<kebab-name> (009 data-model.md Fixture.id). */
export const STILL_ID_PATTERN = /^still\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_FIXTURE_SIDE = 512;
export const MIN_MODEL_FIXTURES = 5;
export const FIXTURE_LICENSE = 'bing-license-filter-unverified';

export class GoldenFormatError extends Error {
  readonly problems: readonly string[];
  constructor(kind: string, problems: readonly string[]) {
    super(`invalid ${kind}:\n  - ${problems.join('\n  - ')}`);
    this.name = 'GoldenFormatError';
    this.problems = problems;
  }
}

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isHex = (v: unknown, length: number) => typeof v === 'string' && new RegExp(`^[0-9a-f]{${length}}$`).test(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isPositiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isIso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isSortedBy = <T>(items: readonly T[], key: (t: T) => string) =>
  items.every((item, i) => i === 0 || key(items[i - 1] as T) < key(item));

function check<T>(kind: string, problems: string[], value: unknown): T {
  if (problems.length > 0) throw new GoldenFormatError(kind, problems);
  return value as T;
}

function modelFileProblems(m: unknown, at: string): string[] {
  if (!isRecord(m)) return [`${at} must be an object`];
  const p: string[] = [];
  if (!isModelName(m.name)) p.push(`${at}.name must be one of the 14 model names (got ${JSON.stringify(m.name)})`);
  if (m.fileName !== `${String(m.name)}.tflite`) p.push(`${at}.fileName must be ${String(m.name)}.tflite`);
  if (!isHex(m.sha256, 64)) p.push(`${at}.sha256 must be 64 lower-case hex characters`);
  if (!isPositiveInt(m.sizeBytes)) p.push(`${at}.sizeBytes must be an integer > 0`);
  if (m.cropMode !== 'shoulders' && m.cropMode !== 'face' && m.cropMode !== 'eyes') p.push(`${at}.cropMode must be shoulders, face or eyes`);
  else if (isModelName(m.name) && CROP_MODES[m.name] !== m.cropMode) p.push(`${at}.cropMode must be ${CROP_MODES[m.name]} for ${m.name}`);
  if (typeof m.premium !== 'boolean') p.push(`${at}.premium must be a boolean`);
  if (!Array.isArray(m.labels) || m.labels.length === 0 || !m.labels.every(isText)) p.push(`${at}.labels must be a non-empty list of labels`);
  return p;
}

export function parseModelsLock(value: unknown): ModelsLock {
  const p: string[] = [];
  if (!isRecord(value)) return check('models.lock.json', ['must be an object'], value);
  if (value.version !== 1) p.push('version must be 1');
  if (!isRecord(value.source) || !isText(value.source.repo) || !/^[^/\s]+\/[^/\s]+$/.test(value.source.repo)) {
    p.push('source.repo must be "<owner>/<repo>"');
  }
  if (!isRecord(value.source) || !isHex(value.source.commit, 40)) p.push('source.commit must be a 40-hex commit SHA');
  if (!Array.isArray(value.models)) {
    p.push('models must be an array');
  } else {
    if (value.models.length !== MODEL_NAMES.length) p.push(`models must have exactly ${MODEL_NAMES.length} entries (got ${value.models.length})`);
    value.models.forEach((m: unknown, i) => p.push(...modelFileProblems(m, `models[${i}]`)));
    if (!isSortedBy(value.models as Rec[], (m) => String(m.name))) p.push('models must be sorted by name, without duplicates');
  }
  return check('models.lock.json', p, value);
}

function fixtureProblems(f: unknown, at: string): string[] {
  if (!isRecord(f)) return [`${at} must be an object`];
  const p: string[] = [];
  const id = typeof f.id === 'string' ? f.id : '';
  const still = f.level === 'still';
  if (still) {
    if (!STILL_ID_PATTERN.test(id)) p.push(`${at}.id must look like still/<kebab-name> (got ${JSON.stringify(f.id)})`);
  }
  const idMatch = FIXTURE_ID_PATTERN.exec(id);
  if (!still && !idMatch) p.push(`${at}.id must look like <model-slug>/<level>-<nn> (got ${JSON.stringify(f.id)})`);
  if (f.level !== 'model' && f.level !== 'pipeline' && !still) p.push(`${at}.level must be model, pipeline or still`);
  else if (idMatch && idMatch[1] !== f.level) p.push(`${at}.id level part must match level ${String(f.level)}`);
  if (still) {
    if (!Array.isArray(f.models) || !f.models.every(isModelName)) p.push(`${at}.models must be a list of model names (may be empty)`);
  } else if (!Array.isArray(f.models) || f.models.length === 0 || !f.models.every(isModelName)) {
    p.push(`${at}.models must be a non-empty list of model names`);
  } else if (f.level === 'model' && f.models.length !== 1) {
    p.push(`${at}.models must have exactly one model at model level`);
  }
  if (f.approvedBy !== undefined && f.approvedBy !== null && !isText(f.approvedBy)) p.push(`${at}.approvedBy must be null or a name`);
  if (f.pipelineExcluded !== undefined) {
    if (f.level !== 'pipeline') p.push(`${at}.pipelineExcluded is allowed only at pipeline level`);
    else if (!isRecord(f.pipelineExcluded) || !isText(f.pipelineExcluded.reason)) p.push(`${at}.pipelineExcluded must be { reason } with a non-empty reason`);
  }
  if (still) {
    const property = invalidStillProperty(f.property);
    if (property) p.push(`${at}.property ${property}`);
    if (!isText(f.purpose)) p.push(`${at}.purpose is required for a still fixture`);
    if (f.sharesFileWith !== undefined && (typeof f.sharesFileWith !== 'string' || !FIXTURE_ID_PATTERN.test(f.sharesFileWith))) {
      p.push(`${at}.sharesFileWith must name a pipeline fixture`);
    }
  } else {
    for (const key of ['property', 'purpose', 'sharesFileWith'] as const) if (f[key] !== undefined) p.push(`${at}.${key} is allowed only for still fixtures`);
  }
  const origin = f.origin;
  if (!isRecord(origin) || !isText(origin.folder)) p.push(`${at}.origin.folder is required`);
  if (!isRecord(origin) || !isText(origin.fileName)) p.push(`${at}.origin.fileName is required`);
  if (!isRecord(origin) || !isText(origin.license)) p.push(`${at}.origin.license is required`);
  if (!isText(f.file)) p.push(`${at}.file is required`);
  if (!isHex(f.sha256, 64)) p.push(`${at}.sha256 must be 64 lower-case hex characters`);
  if (!isPositiveInt(f.width) || !isPositiveInt(f.height)) p.push(`${at}.width and height must be integers > 0`);
  else if (!still && Math.max(f.width, f.height) > MAX_FIXTURE_SIDE) p.push(`${at} longest side must be <= ${MAX_FIXTURE_SIDE}`);
  return p;
}

/** Why a still property is invalid, or undefined (data-model.md Fixture.property). */
export function invalidStillProperty(value: unknown): string | undefined {
  if (!isRecord(value)) return 'is required for a still fixture';
  const keys = Object.keys(value);
  if (keys.length !== 1) return 'must have exactly one of orientation, minPixels, alpha, undecodable, faces';
  const [key] = keys;
  const v = value[key ?? ''];
  switch (key) {
    case 'orientation':
      return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 8 ? undefined : 'orientation must be 1 to 8';
    case 'minPixels':
      return isPositiveInt(v) ? undefined : 'minPixels must be an integer > 0';
    case 'alpha':
    case 'undecodable':
      return v === true ? undefined : `${key} must be true`;
    case 'faces':
      return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? undefined : 'faces must be an integer >= 0';
    default:
      return `has an unknown key ${String(key)}`;
  }
}

export function parseFixtureManifest(value: unknown): FixtureManifest {
  if (!isRecord(value)) return check('fixtures.manifest.json', ['must be an object'], value);
  const p: string[] = [];
  if (value.version !== 1) p.push('version must be 1');
  if (!isText(value.dataset)) p.push('dataset is required');
  if (!isIso(value.selectedAt)) p.push('selectedAt must be an ISO timestamp');
  if (value.approvedBy !== null && !isText(value.approvedBy)) p.push('approvedBy must be null or a name');
  if (!isRecord(value.privateSource) || !isText(value.privateSource.repo) || !isText(value.privateSource.path)) {
    p.push('privateSource must be { repo, path }');
  }
  if (!Array.isArray(value.fixtures)) {
    p.push('fixtures must be an array');
  } else {
    value.fixtures.forEach((f: unknown, i) => p.push(...fixtureProblems(f, `fixtures[${i}]`)));
    const ids = (value.fixtures as Rec[]).map((f) => String(f.id));
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dupes.length > 0) p.push(`fixture ids must be unique (duplicates: ${[...new Set(dupes)].join(', ')})`);
    else if (!isSortedBy(ids, (id) => id)) p.push('fixtures must be sorted by id');
    (value.fixtures as Rec[]).forEach((f, i) => {
      if (typeof f.sharesFileWith !== 'string') return;
      const target = (value.fixtures as Rec[]).find((t) => t.id === f.sharesFileWith);
      if (!target || target.level !== 'pipeline') p.push(`fixtures[${i}].sharesFileWith ${f.sharesFileWith} is not a pipeline fixture in the manifest`);
    });
  }
  return check('fixtures.manifest.json', p, value);
}

/** All labels sharing the highest score. */
export function topLabelsOf(scores: Readonly<Record<string, number>>): string[] {
  const entries = Object.entries(scores);
  if (entries.length === 0) return [];
  const max = Math.max(...entries.map(([, s]) => s));
  return entries.filter(([, s]) => s === max).map(([label]) => label);
}

function outputProblems(o: unknown, at: string, level: unknown, labels?: readonly string[]): string[] {
  if (!isRecord(o)) return [`${at} must be an object`];
  const p: string[] = [];
  if (typeof o.fixtureId !== 'string' || !FIXTURE_ID_PATTERN.test(o.fixtureId)) p.push(`${at}.fixtureId is invalid`);
  if (typeof o.faceFound !== 'boolean') p.push(`${at}.faceFound must be a boolean`);
  if (level === 'model' && o.faceFound !== true) p.push(`${at}.faceFound must be true at model level`);
  // Face census (009 data-model.md FaceCensus): optional, pipeline level only. Consistency with
  // faceFound is a preflight rule (census-missing), so an old reference still parses.
  if (o.faceCount !== undefined || o.faceAreas !== undefined) {
    if (level !== 'pipeline') p.push(`${at} has a face census, which only pipeline-level outputs carry`);
    if (o.faceCount !== undefined && !(typeof o.faceCount === 'number' && Number.isInteger(o.faceCount) && o.faceCount >= 0)) {
      p.push(`${at}.faceCount must be an integer >= 0`);
    }
    if (o.faceAreas !== undefined) {
      const areas = o.faceAreas;
      if (!Array.isArray(areas) || areas.length > 2 || !areas.every(isPositiveInt)) p.push(`${at}.faceAreas must be 0 to 2 integer areas > 0`);
      else if (areas.length === 2 && (areas[0] as number) < (areas[1] as number)) p.push(`${at}.faceAreas must be in descending order`);
    }
  }
  const noFace = level === 'pipeline' && o.faceFound === false;
  if (o.inputSha256 === null) {
    if (!noFace) p.push(`${at}.inputSha256 may be null only at pipeline level when no face was found`);
  } else if (!isHex(o.inputSha256, 64)) {
    p.push(`${at}.inputSha256 must be 64 hex characters or null`);
  }
  if (!isRecord(o.scores) || !Object.values(o.scores).every((s) => typeof s === 'number' && Number.isFinite(s))) {
    p.push(`${at}.scores must map labels to numbers`);
    return p;
  }
  if (!Array.isArray(o.topLabels) || !o.topLabels.every((l) => typeof l === 'string')) {
    p.push(`${at}.topLabels must be a list of labels`);
    return p;
  }
  const scores = o.scores as Record<string, number>;
  if (noFace) {
    if (Object.keys(scores).length > 0 || o.topLabels.length > 0) p.push(`${at} with no face must have empty scores and topLabels`);
    return p;
  }
  // Compare as sets: JS objects enumerate integer-like keys ("1", "10", "100") in numeric order, so the
  // label (tensor) order of e.g. AgeModel5 cannot survive in an object. Scores are always looked up by label.
  if (labels && JSON.stringify(Object.keys(scores).sort()) !== JSON.stringify([...labels].sort())) {
    p.push(`${at}.scores must have exactly one score for every label`);
  }
  const expectedTop = topLabelsOf(scores);
  if (JSON.stringify([...o.topLabels].sort()) !== JSON.stringify([...expectedTop].sort())) {
    p.push(`${at}.topLabels must be all labels tied at the top score (${expectedTop.join(', ')})`);
  }
  return p;
}

/** Validates golden/references/<level>/<Model>.json. `labels` (from the lock) checks the score keys. */
export function parseReferenceFile(value: unknown, labels?: readonly string[]): ReferenceFile {
  if (!isRecord(value)) return check('reference file', ['must be an object'], value);
  const p: string[] = [];
  if (value.version !== 1) p.push('version must be 1');
  if (!isModelName(value.model)) p.push(`model must be one of the 14 model names (got ${JSON.stringify(value.model)})`);
  if (value.level !== 'model' && value.level !== 'pipeline') p.push('level must be model or pipeline');
  if (!isHex(value.modelSha256, 64)) p.push('modelSha256 must be 64 hex characters');
  if (!isIso(value.recordedAt)) p.push('recordedAt must be an ISO timestamp');
  for (const key of ['recorder', 'runtimeVersion', 'device'] as const) if (!isText(value[key])) p.push(`${key} is required`);
  if (!Array.isArray(value.outputs)) {
    p.push('outputs must be an array');
  } else {
    value.outputs.forEach((o: unknown, i) => p.push(...outputProblems(o, `outputs[${i}]`, value.level, labels)));
    if (!isSortedBy(value.outputs as Rec[], (o) => String(o.fixtureId))) p.push('outputs must be sorted by fixtureId, without duplicates');
  }
  return check(`reference ${String(value.level)}/${String(value.model)}`, p, value);
}

export function parseGoldenResults(value: unknown): GoldenResults {
  if (!isRecord(value)) return check('golden-results.json', ['must be an object'], value);
  const p: string[] = [];
  if (value.version !== 1) p.push('version must be 1');
  if (value.platform !== 'android' && value.platform !== 'ios') p.push('platform must be android or ios');
  for (const key of ['appVariant', 'runtime'] as const) if (!isText(value[key])) p.push(`${key} is required`);
  if (!isIso(value.startedAt)) p.push('startedAt must be an ISO timestamp');
  if (!isIso(value.finishedAt)) p.push('finishedAt must be an ISO timestamp');
  if (value.error !== null && typeof value.error !== 'string') p.push('error must be null or a message');
  if (!Array.isArray(value.results)) {
    p.push('results must be an array');
  } else {
    value.results.forEach((r: unknown, i) => {
      const at = `results[${i}]`;
      if (!isRecord(r)) {
        p.push(`${at} must be an object`);
        return;
      }
      if (!isModelName(r.model)) p.push(`${at}.model must be a model name`);
      if (r.level !== 'model' && r.level !== 'pipeline') p.push(`${at}.level must be model or pipeline`);
      if (!isHex(r.modelSha256, 64)) p.push(`${at}.modelSha256 must be 64 hex characters`);
      if (typeof r.durationMs !== 'number' || !Number.isFinite(r.durationMs) || r.durationMs < 0) p.push(`${at}.durationMs must be a number >= 0`);
      p.push(...outputProblems(r, at, r.level));
    });
  }
  return check('golden-results.json', p, value);
}
