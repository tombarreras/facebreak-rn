// `npm run fixtures:select -- --dataset E:\mldata [--models A,B] [--census <results | references dir>]`
// (001 research §5.3, A-6, A-7, A-8; 009 R-6, A-8, A-9): chooses the golden fixtures
// deterministically, converts them to PNG (longest side <= 512) in the gitignored fixtures/private/,
// writes a contact sheet for review, and writes golden/fixtures.manifest.json.
// With --models only those models are re-selected: every other model's fixtures are kept byte for
// byte, the model's existing pipeline fixtures are kept, and new ones continue the numbering. With
// --census, pipeline fixtures whose recorded census is a near-tie or has no face are dropped and
// replaced, each skip printed with its reason (009 FR-018).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { Fixture, FixtureManifest, ModelName } from '@facebreak/core';
import {
  FIXTURE_LICENSE,
  isModelName,
  isNearTie,
  MAX_FIXTURE_SIDE,
  MIN_MODEL_FIXTURES,
  MIN_PIPELINE_FIXTURES,
  MODEL_NAMES,
  MODEL_SLUGS,
  parseFixtureManifest,
  toCanonicalJson,
} from '@facebreak/core';
import sharp from 'sharp';

export const PIPELINE_PER_MODEL = 3;
/** The approver of fixtures chosen under 009's delegated review (constitution, Delegated reviews). */
export const DELEGATED_APPROVER = 'claude (delegated by tombarreras)';
/** Crop-mode prefixes of the cropped test files that the uncropped originals do not have (009 A-8). */
export const CROP_PREFIXES = ['body_', 'shoulders_', 'face_', 'eyes_'] as const;
/**
 * Models that also run on every other model's pipeline fixtures (009 FR-024, 003 FR-038): when one of
 * them is selected, the selector adds it to every pipeline fixture, so the recordings include its
 * outputs on them and 003's flows have recorded expected labels.
 */
export const EVERY_PIPELINE_FIXTURE_MODELS: readonly ModelName[] = ['GenderModel2', 'HairStyleModel4'];

/** Whether the fixture belongs to the model, by the id's slug (`gender/pipeline-01` is GenderModel2's). */
const ownedBy = (f: Fixture, model: ModelName) => f.id.split('/')[0] === MODEL_SLUGS[model];
const inModelOrder = (models: readonly ModelName[]) => MODEL_NAMES.filter((m) => models.includes(m));

/** Model-level (held-out) folder and pipeline-level source folder per model (research §5.3). */
export const DATASET_FOLDERS: Readonly<Record<ModelName, { readonly model: string; readonly pipeline: string }>> = {
  AgeModel5: { model: 'ages-fresh_cropped_test', pipeline: 'ages-fresh' },
  AncestryModel9: { model: 'ancestry-simple_cropped_test', pipeline: 'ancestry' },
  CharacterModel4: { model: 'character_cropped_test', pipeline: 'character' },
  CharacterFlawsModel3: { model: 'character_flaws_cropped_test', pipeline: 'character_flaws' },
  // A-6: no held-out split exists for emotions.
  EmotionsModel1600: { model: 'emotions', pipeline: 'emotions' },
  EyebrowsModel: { model: 'features-eyebrows-simplified_cropped_test', pipeline: 'features-eyebrows-simplified' },
  // 001 A-6: the _test folders without _cropped are these models' held-out sets. 009 A-9:
  // features-eyes holds eye strips with no face, so the full photos come from features.
  EyeColorModel3: { model: 'features-eyes_test', pipeline: 'features' },
  FaceShapeModel1000d: { model: 'face_shape_curated_test', pipeline: 'face_shape_curated' },
  FeaturesFaceModel5: { model: 'features-face_cropped_test', pipeline: 'features-face' },
  GenderModel2: { model: 'gender_cropped_2026_test', pipeline: 'gender' },
  HairColorModel8: { model: 'features-hair color_cropped_test', pipeline: 'features-hair color' },
  HairStyleModel4: { model: 'features-hair_cropped_test', pipeline: 'features-hair' },
  HeadwearModel3: { model: 'features-headwear_cropped_test', pipeline: 'features-headwear' },
  JawModel5: { model: 'features-jaw_cropped_test', pipeline: 'features-jaw' },
};

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif']);
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const byId = (a: Fixture, b: Fixture) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The original's file name for a cropped test file: the crop-mode prefix stripped (009 A-8). */
export function originalFileName(fileName: string): string {
  const prefix = CROP_PREFIXES.find((p) => fileName.startsWith(p));
  return prefix ? fileName.slice(prefix.length) : fileName;
}

interface Candidate {
  readonly label: string;
  readonly fileName: string;
  readonly path: string;
  readonly hash: string;
}

function listDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort();
}

function listImages(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => IMAGE_EXTENSIONS.has(extname(name).toLowerCase()) && statSync(join(dir, name)).isFile())
    .sort();
}

/** Per label (sorted), the images sorted by the SHA-256 of the file. */
function candidatesByLabel(folder: string): Candidate[][] {
  return listDirs(folder).map((label) =>
    listImages(join(folder, label))
      .map((fileName) => {
        const path = join(folder, label, fileName);
        return { label, fileName, path, hash: sha256(readFileSync(path)) };
      })
      .sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0)),
  );
}

/** Round-robin over the labels, taking the next image of each label in hash order. */
export function roundRobin<T>(groups: readonly (readonly T[])[], count: number): T[] {
  const picked: T[] = [];
  for (let round = 0; picked.length < count; round++) {
    let any = false;
    for (const group of groups) {
      const item = group[round];
      if (item === undefined) continue;
      any = true;
      picked.push(item);
      if (picked.length === count) break;
    }
    if (!any) break;
  }
  return picked;
}

async function toPng(source: string, out: string): Promise<{ width: number; height: number; sha256: string }> {
  mkdirSync(dirname(out), { recursive: true });
  const { data, info } = await sharp(source)
    .rotate()
    .resize({ width: MAX_FIXTURE_SIDE, height: MAX_FIXTURE_SIDE, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .toColourspace('srgb')
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });
  writeFileSync(out, data);
  return { width: info.width, height: info.height, sha256: sha256(data) };
}

/** A recorded face census by fixture id (from golden-results.json or reference files). */
export type CensusByFixture = ReadonlyMap<string, readonly { readonly faceCount: number; readonly faceAreas: readonly number[] }[]>;

/** Why a recorded census makes a pipeline fixture unusable, or undefined. */
export function censusSkipReason(census: CensusByFixture, fixtureId: string): string | undefined {
  for (const c of census.get(fixtureId) ?? []) {
    if (c.faceCount === 0) return 'no face found';
    if (isNearTie(c.faceAreas)) return `near-tie (faces ${c.faceAreas[0] ?? 0} and ${c.faceAreas[1] ?? 0} px²)`;
  }
  return undefined;
}

function walkJson(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walkJson(path) : name.endsWith('.json') ? [path] : [];
  });
}

/** Reads the census from a golden-results.json file or a golden/references directory (FR-018). */
export function readCensus(path: string): Map<string, { faceCount: number; faceAreas: number[] }[]> {
  if (!existsSync(path)) throw new Error(`census source ${path} does not exist`);
  const census = new Map<string, { faceCount: number; faceAreas: number[] }[]>();
  const add = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows as { fixtureId?: unknown; faceCount?: unknown; faceAreas?: unknown }[]) {
      if (typeof row.fixtureId !== 'string' || typeof row.faceCount !== 'number' || !Array.isArray(row.faceAreas)) continue;
      const list = census.get(row.fixtureId) ?? [];
      list.push({ faceCount: row.faceCount, faceAreas: row.faceAreas.filter((a): a is number => typeof a === 'number') });
      census.set(row.fixtureId, list);
    }
  };
  for (const file of statSync(path).isDirectory() ? walkJson(path) : [path]) {
    const value = JSON.parse(readFileSync(file, 'utf8')) as { results?: unknown; outputs?: unknown };
    add(value.results);
    add(value.outputs);
  }
  return census;
}

export interface SelectOptions {
  readonly dataset: string;
  readonly repoRoot: string;
  readonly models?: readonly ModelName[];
  /** Recorded census used to drop near-tie or faceless pipeline fixtures (FR-018). */
  readonly census?: CensusByFixture;
  /** Originals rejected in review, as `<folder>/<label>/<file>` (010 T012): never picked, and dropped if already selected. */
  readonly exclude?: ReadonlySet<string>;
  /**
   * Originals added on purpose after the regular picks, per model, as `<folder>/<label>/<file>` (010 R-6:
   * the two-face photo). Each must be the original of a held-out image (009 FR-020).
   */
  readonly include?: Readonly<Partial<Record<ModelName, readonly string[]>>>;
  /** Search the whole held-out split, not only the model-level picks, for pipeline originals (009 --models). */
  readonly searchHeldOut?: boolean;
  readonly now?: () => Date;
  readonly log?: (line: string) => void;
}

export interface ShortPipelineModel {
  readonly model: ModelName;
  readonly count: number;
  readonly min: number;
  /** The folders searched. */
  readonly searched: readonly string[];
}

export interface SelectResult {
  readonly manifest: FixtureManifest;
  readonly contactSheet: string;
  readonly shortModels: readonly ModelName[];
  /** Models left below their pipeline minimum (009 US4 scenario 5). */
  readonly shortPipelineModels: readonly ShortPipelineModel[];
}

async function writeContactSheet(paths: readonly string[], out: string): Promise<void> {
  const cell = 128;
  const columns = 10;
  const rows = Math.max(1, Math.ceil(paths.length / columns));
  const composites = await Promise.all(
    paths.map(async (path, i) => ({
      input: await sharp(path).resize(cell, cell, { fit: 'cover' }).png().toBuffer(),
      left: (i % columns) * cell,
      top: Math.floor(i / columns) * cell,
    })),
  );
  await sharp({ create: { width: columns * cell, height: rows * cell, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .composite(composites)
    .png()
    .toFile(out);
}

function readPrevious(manifestPath: string): FixtureManifest | undefined {
  if (!existsSync(manifestPath)) return undefined;
  try {
    return parseFixtureManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
  } catch {
    return undefined;
  }
}

const numberOf = (id: string) => Number(/-(\d+)$/.exec(id)?.[1] ?? '0');

export async function selectFixtures(options: SelectOptions): Promise<SelectResult> {
  const log = options.log ?? ((line: string) => console.log(line));
  if (!existsSync(options.dataset)) throw new Error(`dataset ${options.dataset} does not exist`);
  const privateDir = join(options.repoRoot, 'fixtures', 'private');
  const manifestPath = join(options.repoRoot, 'golden', 'fixtures.manifest.json');
  const previous = readPrevious(manifestPath);
  const selected = options.models ?? MODEL_NAMES;
  const partial = options.models !== undefined && previous !== undefined;
  const census = options.census ?? new Map();
  const exclude = options.exclude ?? new Set<string>();

  // --models: every other model's fixtures stay exactly as they are.
  // A fixture belongs to the model its id names; one another model also runs on (FR-024) is kept.
  const fixtures: Fixture[] = partial ? previous.fixtures.filter((f) => f.level === 'still' || !selected.some((m) => ownedBy(f, m))) : [];
  const shortModels: ModelName[] = [];
  const shortPipelineModels: ShortPipelineModel[] = [];
  for (const model of selected) {
    const slug = MODEL_SLUGS[model];
    const folders = DATASET_FOLDERS[model];
    const groups = candidatesByLabel(join(options.dataset, folders.model));
    const picked = roundRobin(groups, MIN_MODEL_FIXTURES);
    if (picked.length < MIN_MODEL_FIXTURES) shortModels.push(model);
    for (const [index, candidate] of picked.entries()) {
      const id = `${slug}/model-${String(index + 1).padStart(2, '0')}`;
      const png = await toPng(candidate.path, join(privateDir, ...`${id}.png`.split('/')));
      fixtures.push({
        id,
        level: 'model',
        models: [model],
        origin: { folder: folders.model, fileName: `${candidate.label}/${candidate.fileName}`, license: FIXTURE_LICENSE },
        file: `${id}.png`,
        ...png,
      });
    }

    // Pipeline level: keep the model's existing pipeline fixtures (--models) unless their census
    // rules them out, then add originals of held-out images: the model-level picks first, then the
    // rest of the held-out split in the same order (only held-out images, so FR-020 holds).
    const existing = partial ? previous.fixtures.filter((f) => f.level === 'pipeline' && ownedBy(f, model)) : [];
    const used = new Set<string>();
    let pipelineCount = 0;
    let nextNumber = 1;
    for (const f of existing) {
      used.add(`${f.origin.folder}/${f.origin.fileName}`);
      nextNumber = Math.max(nextNumber, numberOf(f.id) + 1);
      const reason = exclude.has(`${f.origin.folder}/${f.origin.fileName}`) ? 'rejected in review' : censusSkipReason(census, f.id);
      if (reason) {
        log(`skip ${f.origin.folder}/${f.origin.fileName}: ${reason}`);
        continue;
      }
      fixtures.push(f);
      if (f.pipelineExcluded === undefined) pipelineCount += 1;
    }
    const pickedPaths = new Set(picked.map((c) => c.path));
    const rest = roundRobin(groups, Number.MAX_SAFE_INTEGER).filter((c) => !pickedPaths.has(c.path));
    // 001's rule takes originals of the model-level picks only; a --models run from the command line
    // also searches the rest of the held-out split to reach the minimum.
    const addPipeline = async (originName: string, original: string) => {
      used.add(`${folders.pipeline}/${originName}`);
      const pid = `${slug}/pipeline-${String(nextNumber).padStart(2, '0')}`;
      nextNumber += 1;
      pipelineCount += 1;
      const ppng = await toPng(original, join(privateDir, ...`${pid}.png`.split('/')));
      fixtures.push({
        id: pid,
        level: 'pipeline',
        models: [model],
        origin: { folder: folders.pipeline, fileName: originName, license: FIXTURE_LICENSE },
        file: `${pid}.png`,
        ...ppng,
        ...(partial ? { approvedBy: DELEGATED_APPROVER } : {}),
      });
    };
    for (const candidate of options.searchHeldOut ? [...picked, ...rest] : picked) {
      if (pipelineCount >= PIPELINE_PER_MODEL) break;
      const originName = `${candidate.label}/${originalFileName(candidate.fileName)}`;
      const original = join(options.dataset, folders.pipeline, ...originName.split('/'));
      if (used.has(`${folders.pipeline}/${originName}`) || exclude.has(`${folders.pipeline}/${originName}`) || !existsSync(original)) continue;
      await addPipeline(originName, original);
    }
    for (const name of options.include?.[model] ?? []) {
      if (used.has(name)) continue;
      const originName = name.slice(folders.pipeline.length + 1);
      const original = join(options.dataset, folders.pipeline, ...originName.split('/'));
      const heldOut = [...picked, ...rest].some((c) => `${c.label}/${originalFileName(c.fileName)}` === originName);
      if (!name.startsWith(`${folders.pipeline}/`) || !heldOut || !existsSync(original)) {
        throw new Error(`include ${name}: not the original in ${folders.pipeline} of a held-out ${folders.model} image for ${model} (009 FR-020)`);
      }
      await addPipeline(originName, original);
    }
    const min = MIN_PIPELINE_FIXTURES[model];
    if (pipelineCount < min) {
      shortPipelineModels.push({ model, count: pipelineCount, min, searched: [join(options.dataset, folders.model), join(options.dataset, folders.pipeline)] });
    }
    log(`fixtures:select: ${model}: ${picked.length} model-level, ${pipelineCount} pipeline-level`);
  }
  // 009 FR-024: the models of EVERY_PIPELINE_FIXTURE_MODELS run on every pipeline fixture, once they
  // are selected in this run or the manifest already has pipeline fixtures for them.
  const everywhere = EVERY_PIPELINE_FIXTURE_MODELS.filter((m) => selected.includes(m) || fixtures.some((f) => f.level === 'pipeline' && f.models.includes(m)));
  for (const [i, f] of fixtures.entries()) {
    const missing = everywhere.filter((m) => !f.models.includes(m));
    if (f.level !== 'pipeline' || missing.length === 0) continue;
    fixtures[i] = { ...f, models: inModelOrder([...f.models, ...missing]) };
    log(`fixtures:select: ${f.id} also runs ${missing.join(', ')} (009 FR-024)`);
  }
  fixtures.sort(byId);

  // Keep selectedAt and approvedBy when the selection did not change, so a re-run is a no-op. A
  // --models run keeps the manifest-level approver: its new fixtures carry their own.
  const fixturesJson = (m: FixtureManifest) => toCanonicalJson('manifest', { ...m, selectedAt: '', approvedBy: null });
  const same = previous !== undefined && previous.dataset === options.dataset && fixturesJson(previous) === fixturesJson({ ...previous, fixtures });
  const manifest: FixtureManifest = {
    version: 1,
    dataset: options.dataset,
    selectedAt: same && previous ? previous.selectedAt : (options.now ?? (() => new Date()))().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    approvedBy: (same || partial) && previous ? previous.approvedBy : null,
    privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
    fixtures,
  };
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, toCanonicalJson('manifest', manifest));

  const contactSheet = join(privateDir, 'contact-sheet.png');
  mkdirSync(privateDir, { recursive: true });
  await writeContactSheet(
    fixtures.filter((f) => selected.some((m) => f.models.includes(m)) && existsSync(join(privateDir, ...f.file.split('/')))).map((f) => join(privateDir, ...f.file.split('/'))),
    contactSheet,
  );
  return { manifest, contactSheet, shortModels, shortPipelineModels };
}

/** An exclude list: one `<folder>/<label>/<file>` per line; blank lines and `#` comments ignored; `\` read as `/`. */
export function readExcludeList(text: string): Set<string> {
  return new Set(
    text
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, '').trim().replace(/\\/g, '/'))
      .filter(Boolean),
  );
}

/** An include list: one `<Model> <folder>/<label>/<file>` per line; blank lines and `#` comments ignored. */
export function readIncludeList(text: string): Partial<Record<ModelName, string[]>> {
  const include: Partial<Record<ModelName, string[]>> = {};
  for (const line of readExcludeList(text)) {
    const space = line.indexOf(' ');
    const model = line.slice(0, space);
    if (space < 0 || !isModelName(model)) throw new Error(`include line must be "<Model> <folder>/<label>/<file>" (got ${JSON.stringify(line)})`);
    (include[model] ??= []).push(line.slice(space + 1).trim());
  }
  return include;
}

export function parseModelList(value: string | undefined): ModelName[] | undefined {
  if (value === undefined) return undefined;
  const names = value.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = names.filter((n) => !isModelName(n));
  if (unknown.length > 0) throw new Error(`unknown model(s) in --models: ${unknown.join(', ')}`);
  return names.filter(isModelName);
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { dataset: { type: 'string' }, models: { type: 'string' }, census: { type: 'string' }, exclude: { type: 'string' }, include: { type: 'string' } }, strict: true });
  if (!values.dataset) {
    console.error('Usage: npm run fixtures:select -- --dataset <path, e.g. E:\\mldata> [--models A,B] [--census <golden-results.json | golden/references>] [--exclude <file of rejected <folder>/<label>/<file> lines>] [--include <file of <Model> <folder>/<label>/<file> lines>]');
    process.exitCode = 2;
  } else {
    const dataset = values.dataset;
    Promise.resolve()
      .then(() => {
        const models = parseModelList(values.models);
        const census = values.census ? readCensus(values.census) : undefined;
        const exclude = values.exclude ? readExcludeList(readFileSync(values.exclude, 'utf8')) : undefined;
        const include = values.include ? readIncludeList(readFileSync(values.include, 'utf8')) : undefined;
        return selectFixtures({
          dataset,
          repoRoot,
          ...(models ? { models, searchHeldOut: true } : {}),
          ...(census ? { census } : {}),
          ...(exclude ? { exclude } : {}),
          ...(include ? { include } : {}),
        });
      })
      .then(
        (result) => {
          console.log(`fixtures:select: ${result.manifest.fixtures.length} fixtures; review ${result.contactSheet}`);
          if (result.shortModels.length > 0) {
            console.error(`fixtures:select: fewer than ${MIN_MODEL_FIXTURES} model-level fixtures for ${result.shortModels.join(', ')}`);
            process.exitCode = 1;
          }
          for (const short of result.shortPipelineModels) {
            console.error(`fixtures:select: ${short.model} has ${short.count} pipeline-level fixtures, below its minimum of ${short.min}; searched ${short.searched.join(' and ')}`);
            process.exitCode = 1;
          }
        },
        (error: unknown) => {
          console.error(`fixtures:select failed: ${error instanceof Error ? error.message : String(error)}`);
          process.exitCode = 1;
        },
      );
  }
}
