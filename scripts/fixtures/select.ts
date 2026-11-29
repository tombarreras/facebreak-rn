// `npm run fixtures:select -- --dataset E:\mldata` (research §5.3, A-6, A-7, A-8): chooses the
// golden fixtures deterministically, converts them to PNG (longest side <= 512) in the gitignored
// fixtures/private/, writes a contact sheet for the maintainer's review, and writes
// golden/fixtures.manifest.json.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { Fixture, FixtureManifest, ModelName } from '@facebreak/core';
import { FIXTURE_LICENSE, MAX_FIXTURE_SIDE, MIN_MODEL_FIXTURES, MODEL_NAMES, MODEL_SLUGS, parseFixtureManifest, toCanonicalJson } from '@facebreak/core';
import sharp from 'sharp';

export const PIPELINE_PER_MODEL = 3;

/** Model-level (held-out) folder and pipeline-level source folder per model (research §5.3). */
export const DATASET_FOLDERS: Readonly<Record<ModelName, { readonly model: string; readonly pipeline: string }>> = {
  AgeModel5: { model: 'ages-fresh_cropped_test', pipeline: 'ages-fresh' },
  AncestryModel9: { model: 'ancestry-simple_cropped_test', pipeline: 'ancestry' },
  CharacterModel4: { model: 'character_cropped_test', pipeline: 'character' },
  CharacterFlawsModel3: { model: 'character_flaws_cropped_test', pipeline: 'character_flaws' },
  // A-6: no held-out split exists for emotions.
  EmotionsModel1600: { model: 'emotions', pipeline: 'emotions' },
  EyebrowsModel: { model: 'features-eyebrows-simplified_cropped_test', pipeline: 'features-eyebrows-simplified' },
  // A-6: the _test folders without _cropped are these models' held-out sets.
  EyeColorModel3: { model: 'features-eyes_test', pipeline: 'features-eyes' },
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

export interface SelectOptions {
  readonly dataset: string;
  readonly repoRoot: string;
  readonly models?: readonly ModelName[];
  readonly now?: () => Date;
  readonly log?: (line: string) => void;
}

export interface SelectResult {
  readonly manifest: FixtureManifest;
  readonly contactSheet: string;
  readonly shortModels: readonly ModelName[];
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

export async function selectFixtures(options: SelectOptions): Promise<SelectResult> {
  const log = options.log ?? ((line: string) => console.log(line));
  const privateDir = join(options.repoRoot, 'fixtures', 'private');
  const fixtures: Fixture[] = [];
  const shortModels: ModelName[] = [];
  for (const model of options.models ?? MODEL_NAMES) {
    const slug = MODEL_SLUGS[model];
    const folders = DATASET_FOLDERS[model];
    const picked = roundRobin(candidatesByLabel(join(options.dataset, folders.model)), MIN_MODEL_FIXTURES);
    if (picked.length < MIN_MODEL_FIXTURES) shortModels.push(model);
    let pipelineCount = 0;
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
      // A-7: the pipeline-level fixture is the uncropped original with the same file name.
      const original = join(options.dataset, folders.pipeline, candidate.label, candidate.fileName);
      if (pipelineCount < PIPELINE_PER_MODEL && existsSync(original)) {
        pipelineCount += 1;
        const pid = `${slug}/pipeline-${String(pipelineCount).padStart(2, '0')}`;
        const ppng = await toPng(original, join(privateDir, ...`${pid}.png`.split('/')));
        fixtures.push({
          id: pid,
          level: 'pipeline',
          models: [model],
          origin: { folder: folders.pipeline, fileName: `${candidate.label}/${candidate.fileName}`, license: FIXTURE_LICENSE },
          file: `${pid}.png`,
          ...ppng,
        });
      }
    }
    log(`fixtures:select: ${model}: ${picked.length} model-level, ${pipelineCount} pipeline-level`);
  }
  fixtures.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // Keep selectedAt and approvedBy when the selection did not change, so a re-run is a no-op.
  const manifestPath = join(options.repoRoot, 'golden', 'fixtures.manifest.json');
  let previous: FixtureManifest | undefined;
  if (existsSync(manifestPath)) {
    try {
      previous = parseFixtureManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
    } catch {
      previous = undefined;
    }
  }
  const fixturesJson = (m: FixtureManifest) => toCanonicalJson('manifest', { ...m, selectedAt: '', approvedBy: null });
  const same =
    previous !== undefined &&
    previous.dataset === options.dataset &&
    fixturesJson(previous) === fixturesJson({ ...previous, fixtures });
  const manifest: FixtureManifest = {
    version: 1,
    dataset: options.dataset,
    selectedAt: same && previous ? previous.selectedAt : (options.now ?? (() => new Date()))().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    approvedBy: same && previous ? previous.approvedBy : null,
    privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
    fixtures,
  };
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, toCanonicalJson('manifest', manifest));

  const contactSheet = join(privateDir, 'contact-sheet.png');
  mkdirSync(privateDir, { recursive: true });
  await writeContactSheet(
    fixtures.map((f) => join(privateDir, ...f.file.split('/'))),
    contactSheet,
  );
  return { manifest, contactSheet, shortModels };
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { dataset: { type: 'string' } }, strict: true });
  if (!values.dataset) {
    console.error('Usage: npm run fixtures:select -- --dataset <path to the dataset, e.g. E:\\mldata>');
    process.exitCode = 2;
  } else {
    selectFixtures({ dataset: values.dataset, repoRoot }).then(
      (result) => {
        console.log(`fixtures:select: ${result.manifest.fixtures.length} fixtures; review ${result.contactSheet}, then set approvedBy`);
        if (result.shortModels.length > 0) {
          console.error(`fixtures:select: fewer than ${MIN_MODEL_FIXTURES} model-level fixtures for ${result.shortModels.join(', ')}`);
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
