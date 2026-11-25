// Generates the committed synthetic fixtures (research §7): small PNGs with no people in them,
// used by the fake frame source in the smoke flow and in tests. Deterministic: the same bytes on
// every run and every OS. `npm run fixtures:synthetic`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePngToRgba, sha256Hex } from '@facebreak/core';
import { encode } from 'fast-png';

export interface SyntheticFixtureEntry {
  /** `synthetic/<name>` */
  readonly id: string;
  /** PNG paths relative to fixtures/synthetic/, in order. */
  readonly frames: readonly string[];
  /** SHA-256 of each PNG file, in frame order. */
  readonly sha256: readonly string[];
  /** SHA-256 of each frame's decoded RGBA8 pixels, in frame order. */
  readonly pixelSha256: readonly string[];
}

export interface SyntheticManifest {
  readonly version: 1;
  readonly fixtures: readonly SyntheticFixtureEntry[];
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
export function synthesize(): { readonly fixtures: readonly { id: string; files: { name: string; png: Uint8Array }[] }[] } {
  const gradient = rgbaImage((x, y) => [Math.round((x * 255) / (SIZE - 1)), Math.round((y * 255) / (SIZE - 1)), 128]);
  const checkerboard = rgbaImage((x, y) => ((Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0 ? [240, 240, 240] : [16, 16, 16]));
  return {
    fixtures: [
      { id: 'synthetic/checkerboard', files: [{ name: 'checkerboard.png', png: encodeRgba(checkerboard) }] },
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

/** Writes the PNGs and synthetic.json into `outDir` and returns the manifest. */
export function generateSynthetic(outDir: string): SyntheticManifest {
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
    fixtures.push({ id: fixture.id, frames, sha256, pixelSha256 });
  }
  const manifest: SyntheticManifest = { version: 1, fixtures };
  writeFileSync(join(outDir, 'synthetic.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const outDir = join(repoRoot, 'fixtures', 'synthetic');
  const manifest = generateSynthetic(outDir);
  console.log(`fixtures:synthetic: wrote ${manifest.fixtures.length} fixtures to fixtures/synthetic/`);
}
