// Generates the committed synthetic fixtures (research §7): small PNGs with no people in them,
// used by the fake frame source in the smoke flow and in tests. Deterministic: the same bytes on
// every run and every OS. `npm run fixtures:synthetic`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { StillProperty } from '@facebreak/core';
import { decodePngToRgba, sha256Hex } from '@facebreak/core';
import { encode } from 'fast-png';
import sharp from 'sharp';

export interface SyntheticFixtureEntry {
  /** `synthetic/<name>` */
  readonly id: string;
  /** PNG paths relative to fixtures/synthetic/, in order. */
  readonly frames: readonly string[];
  /** SHA-256 of each PNG file, in frame order. */
  readonly sha256: readonly string[];
  /** SHA-256 of each frame's decoded RGBA8 pixels, in frame order. */
  readonly pixelSha256: readonly string[];
  /** What 004 uses it for, when it doubles as a still image (the no-face image, 009 FR-027, A-25). */
  readonly purpose?: string;
}

/** 009 FR-027: the checkerboard is the no-face still image (research A-25). */
export const NO_FACE_PURPOSE = '004: a photo with no face (FR-027 no-face image) shows the no-face message instead of a classification';

/** A committed still-image fixture for 004 (009 FR-027 - FR-029, data-model.md "Synthetic list"). */
export interface SyntheticStillEntry {
  /** `still/<kebab-name>` */
  readonly id: string;
  /** Path relative to fixtures/synthetic/. */
  readonly file: string;
  readonly sha256: string;
  readonly property: StillProperty;
  readonly purpose: string;
}

export interface SyntheticManifest {
  readonly version: 1;
  readonly fixtures: readonly SyntheticFixtureEntry[];
  /** Still images for 004; not frames, so the fake frame source and the asset map ignore them. */
  readonly stills: readonly SyntheticStillEntry[];
}

const SIZE = 64;

function rgbaImage(draw: (x: number, y: number) => [number, number, number]): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = draw(x, y);
      const i = (y * SIZE + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

// 3x5 bitmap digits for the numbered sequence frames.
const DIGITS: Record<string, readonly string[]> = {
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
};

function digitFrame(digit: string, background: [number, number, number]): Uint8Array {
  const glyph = DIGITS[digit] ?? [];
  const scale = 8;
  const left = Math.floor((SIZE - 3 * scale) / 2);
  const top = Math.floor((SIZE - 5 * scale) / 2);
  return rgbaImage((x, y) => {
    const gx = Math.floor((x - left) / scale);
    const gy = Math.floor((y - top) / scale);
    const on = gx >= 0 && gx < 3 && gy >= 0 && gy < 5 && glyph[gy]?.[gx] === '1';
    return on ? [255, 255, 255] : background;
  });
}

function encodeRgba(data: Uint8Array): Uint8Array {
  return encode({ width: SIZE, height: SIZE, data, depth: 8, channels: 4 });
}

/** The synthetic images, by file name. */
export function synthesize(): { readonly fixtures: readonly { id: string; files: { name: string; png: Uint8Array }[]; purpose?: string }[] } {
  const gradient = rgbaImage((x, y) => [Math.round((x * 255) / (SIZE - 1)), Math.round((y * 255) / (SIZE - 1)), 128]);
  const checkerboard = rgbaImage((x, y) => ((Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0 ? [240, 240, 240] : [16, 16, 16]));
  return {
    fixtures: [
      { id: 'synthetic/checkerboard', files: [{ name: 'checkerboard.png', png: encodeRgba(checkerboard) }], purpose: NO_FACE_PURPOSE },
      { id: 'synthetic/gradient', files: [{ name: 'gradient.png', png: encodeRgba(gradient) }] },
      {
        id: 'synthetic/sequence-3',
        files: [
          { name: 'sequence-3/frame-1.png', png: encodeRgba(digitFrame('1', [200, 40, 40])) },
          { name: 'sequence-3/frame-2.png', png: encodeRgba(digitFrame('2', [40, 160, 40])) },
          { name: 'sequence-3/frame-3.png', png: encodeRgba(digitFrame('3', [40, 40, 200])) },
        ],
      },
    ],
  };
}

const STILL_W = 48;
const STILL_H = 32;

/** An asymmetric arrow pointing right with a mark in the top-left corner, so any rotation or flip shows. */
function arrowRgb(): Uint8Array {
  const data = new Uint8Array(STILL_W * STILL_H * 3);
  for (let y = 0; y < STILL_H; y++) {
    for (let x = 0; x < STILL_W; x++) {
      const shaft = y >= 13 && y < 19 && x >= 6 && x < 32;
      const head = x >= 32 && x < 44 && Math.abs(y - 16) <= 44 - x - 2;
      const corner = x < 6 && y < 6;
      const [r, g, b] = corner ? [220, 30, 30] : shaft || head ? [20, 20, 20] : [235, 235, 235];
      const i = (y * STILL_W + x) * 3;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }
  return data;
}

/** A JPEG start-of-image marker followed by deterministic bytes that no decoder accepts. */
export function corruptJpeg(): Uint8Array {
  const bytes = new Uint8Array(512);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  let x = 0x2545f491;
  for (let i = 6; i < bytes.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    bytes[i] = (x >>> 0) & 0xff;
  }
  return bytes;
}

/** A 64x64 RGBA PNG whose left half is fully transparent. */
function transparentPng(): Uint8Array {
  const data = rgbaImage((x, y) => [40 + x * 3, 120, 200 - y * 2]);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE / 2; x++) data[(y * SIZE + x) * 4 + 3] = 0;
  return encode({ width: SIZE, height: SIZE, data, depth: 8, channels: 4 });
}

/** The committed still images (009 R-11, A-14): EXIF orientations 1 to 8, transparency, a corrupt JPEG. */
export async function synthesizeStills(): Promise<{ id: string; file: string; bytes: Uint8Array; property: StillProperty; purpose: string }[]> {
  const raw = arrowRgb();
  const stills = [];
  for (let orientation = 1; orientation <= 8; orientation++) {
    const bytes = await sharp(raw, { raw: { width: STILL_W, height: STILL_H, channels: 3 } })
      .jpeg({ quality: 90 })
      .withMetadata({ orientation })
      .toBuffer();
    stills.push({
      id: `still/exif-${orientation}`,
      file: `still/exif-${orientation}.jpg`,
      bytes: new Uint8Array(bytes),
      property: { orientation },
      purpose: `004: a photo with EXIF orientation ${orientation} is shown upright (the arrow points right, red mark top left)`,
    });
  }
  stills.push({
    id: 'still/transparent',
    file: 'still/transparent.png',
    bytes: transparentPng(),
    property: { alpha: true } as const,
    purpose: '004: a PNG with a transparent region is shown and classified without failing',
  });
  stills.push({
    id: 'still/corrupt',
    file: 'still/corrupt.jpg',
    bytes: corruptJpeg(),
    property: { undecodable: true } as const,
    purpose: '004: a file that cannot be decoded shows an error instead of crashing',
  });
  return stills;
}

/** Writes the PNGs, the still images and synthetic.json into `outDir` and returns the manifest. */
export async function generateSynthetic(outDir: string): Promise<SyntheticManifest> {
  const fixtures: SyntheticFixtureEntry[] = [];
  for (const fixture of synthesize().fixtures) {
    const frames: string[] = [];
    const sha256: string[] = [];
    const pixelSha256: string[] = [];
    for (const file of fixture.files) {
      const path = join(outDir, ...file.name.split('/'));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, file.png);
      frames.push(file.name);
      sha256.push(sha256Hex(file.png));
      pixelSha256.push(sha256Hex(decodePngToRgba(file.png).data));
    }
    fixtures.push({ id: fixture.id, frames, sha256, pixelSha256, ...(fixture.purpose ? { purpose: fixture.purpose } : {}) });
  }
  const stills: SyntheticStillEntry[] = [];
  for (const still of await synthesizeStills()) {
    const path = join(outDir, ...still.file.split('/'));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, still.bytes);
    stills.push({ id: still.id, file: still.file, sha256: sha256Hex(still.bytes), property: still.property, purpose: still.purpose });
  }
  const manifest: SyntheticManifest = { version: 1, fixtures, stills };
  writeFileSync(join(outDir, 'synthetic.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const outDir = join(repoRoot, 'fixtures', 'synthetic');
  generateSynthetic(outDir).then(
    (manifest) => console.log(`fixtures:synthetic: wrote ${manifest.fixtures.length} fixtures and ${manifest.stills.length} still images to fixtures/synthetic/`),
    (error: unknown) => {
      console.error(`fixtures:synthetic failed: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    },
  );
}
