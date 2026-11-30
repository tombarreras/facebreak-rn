// `npm run fixtures:still -- --face <fixture id> [--dataset E:\mldata --two-faces <pipeline fixture id>]`
// (009 FR-027, R-11, A-5, A-15): writes the private still-image fixtures for 004 into the gitignored
// fixtures/private/still/ and adds them to golden/fixtures.manifest.json:
// - still/50mp: an approved face fixture upscaled with lanczos3 to 8700x5800 (50.46 MP), JPEG q90;
// - still/two-faces: the original photo of the multi-face pipeline fixture, longest side capped at
//   4096 px, sharing that fixture's census (sharesFileWith). Only with --two-faces (and --dataset),
//   because the multi-face pipeline fixture has to exist first; an existing entry is kept otherwise.
// Both contain real faces, so they are published to the private store (npm run fixtures:publish),
// never committed here.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { Fixture, FixtureManifest } from '@facebreak/core';
import { FIXTURE_LICENSE, parseFixtureManifest, toCanonicalJson } from '@facebreak/core';
import type { Sharp } from 'sharp';
import sharp from 'sharp';

import { DELEGATED_APPROVER } from './select.ts';

export const TWO_FACES_MAX_SIDE = 4096;
export const FIFTY_MP = { width: 8700, height: 5800 } as const;
export const FIFTY_MP_MIN_PIXELS = 50_000_000;

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export interface StillOptions {
  readonly repoRoot: string;
  /** The dataset root (E:\mldata); needed only with twoFaces. */
  readonly dataset?: string;
  /** The multi-face pipeline fixture whose original becomes still/two-faces (A-15); omitted: 50 MP only. */
  readonly twoFaces?: string;
  /** The approved face fixture upscaled into still/50mp. */
  readonly face: string;
  /** Size of the upscaled image (tests use a smaller one). */
  readonly fiftyMp?: { readonly width: number; readonly height: number };
}

async function writeJpeg(pipeline: Sharp, out: string): Promise<{ width: number; height: number; sha256: string }> {
  mkdirSync(dirname(out), { recursive: true });
  const { data, info } = await pipeline.jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
  writeFileSync(out, data);
  return { width: info.width, height: info.height, sha256: sha256(data) };
}

/** Generates the stills and returns the manifest with their entries added or replaced. */
export async function generateStills(options: StillOptions): Promise<FixtureManifest> {
  const manifestPath = join(options.repoRoot, 'golden', 'fixtures.manifest.json');
  const manifest = parseFixtureManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
  const privateDir = join(options.repoRoot, 'fixtures', 'private');
  const find = (id: string) => {
    const fixture = manifest.fixtures.find((f) => f.id === id);
    if (!fixture) throw new Error(`${id} is not in golden/fixtures.manifest.json`);
    return fixture;
  };

  const stills: Fixture[] = [];
  if (options.twoFaces !== undefined) {
    const multi = find(options.twoFaces);
    if (multi.level !== 'pipeline') throw new Error(`${options.twoFaces} must be a pipeline fixture`);
    if (!options.dataset) throw new Error('--dataset is needed with --two-faces');
    const original = join(options.dataset, multi.origin.folder, ...multi.origin.fileName.split('/'));
    if (!existsSync(original)) throw new Error(`the original of ${options.twoFaces} (${original}) does not exist`);
    const twoFaces = await writeJpeg(
      sharp(original).rotate().resize({ width: TWO_FACES_MAX_SIDE, height: TWO_FACES_MAX_SIDE, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb'),
      join(privateDir, 'still', 'two-faces.jpg'),
    );
    stills.push({
      id: 'still/two-faces',
      level: 'still',
      models: [],
      origin: { folder: multi.origin.folder, fileName: multi.origin.fileName, license: multi.origin.license },
      file: 'still/two-faces.jpg',
      ...twoFaces,
      approvedBy: DELEGATED_APPROVER,
      property: { faces: 2 },
      purpose: '004: a photo with two faces classifies the largest one',
      sharesFileWith: multi.id,
    });
  }

  const face = find(options.face);
  const facePath = join(privateDir, ...face.file.split('/'));
  if (!existsSync(facePath)) throw new Error(`${facePath} is missing: run npm run assets:fetch`);
  const size = options.fiftyMp ?? FIFTY_MP;
  const fifty = await writeJpeg(
    sharp(facePath).resize(size.width, size.height, { kernel: 'lanczos3', fit: 'cover' }).removeAlpha().toColourspace('srgb'),
    join(privateDir, 'still', '50mp.jpg'),
  );
  stills.push({
    id: 'still/50mp',
    level: 'still',
    models: [],
    origin: { folder: 'derived', fileName: `${face.file} upscaled ${size.width}x${size.height} lanczos3 q90`, license: FIXTURE_LICENSE },
    file: 'still/50mp.jpg',
    ...fifty,
    approvedBy: DELEGATED_APPROVER,
    property: { minPixels: FIFTY_MP_MIN_PIXELS },
    purpose: '004: a 50 MP photo is shown and classified without running out of memory',
  });

  const fixtures = [...manifest.fixtures.filter((f) => !stills.some((s) => s.id === f.id)), ...stills].sort((a, b) => (a.id < b.id ? -1 : 1));
  const updated: FixtureManifest = { ...manifest, fixtures };
  writeFileSync(manifestPath, toCanonicalJson('manifest', parseFixtureManifest(updated)));
  return updated;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { dataset: { type: 'string' }, 'two-faces': { type: 'string' }, face: { type: 'string' } }, strict: true });
  const twoFaces = values['two-faces'];
  if (!values.face || (twoFaces !== undefined && !values.dataset)) {
    console.error('Usage: npm run fixtures:still -- --face <fixture id> [--dataset <E:\\mldata> --two-faces <pipeline fixture id>]');
    process.exitCode = 2;
  } else {
    generateStills({ repoRoot, face: values.face, ...(values.dataset ? { dataset: values.dataset } : {}), ...(twoFaces ? { twoFaces } : {}) }).then(
      () => console.log(`fixtures:still: wrote fixtures/private/still/${twoFaces ? 'two-faces.jpg and ' : ''}50mp.jpg; publish them with npm run fixtures:publish`),
      (error: unknown) => {
        console.error(`fixtures:still failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      },
    );
  }
}
