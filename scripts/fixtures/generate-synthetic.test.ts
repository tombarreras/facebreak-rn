import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { sha256Hex } from '@facebreak/core';

import type { SyntheticManifest } from './generate-synthetic.ts';
import { generateSynthetic, NO_FACE_PURPOSE } from './generate-synthetic.ts';

const committedDir = resolve(__dirname, '..', '..', 'fixtures', 'synthetic');

describe('scripts/fixtures/generate-synthetic.ts', () => {
  let first: string;
  let second: string;

  beforeAll(async () => {
    first = mkdtempSync(join(tmpdir(), 'facebreak-synth-a-'));
    second = mkdtempSync(join(tmpdir(), 'facebreak-synth-b-'));
    await generateSynthetic(first);
    await generateSynthetic(second);
  }, 60_000);
  afterAll(() => {
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  });

  const committed = JSON.parse(readFileSync(join(committedDir, 'synthetic.json'), 'utf8')) as SyntheticManifest;

  it('lists the gradient, the checkerboard and the 3-frame sequence', () => {
    expect(committed.fixtures.map((f) => [f.id, f.frames.length])).toEqual([
      ['synthetic/checkerboard', 1],
      ['synthetic/gradient', 1],
      ['synthetic/sequence-3', 3],
    ]);
  });

  // Review finding (009 FR-027, US5 scenario 1): the no-face image has a stated purpose.
  it('states the purpose of the checkerboard as the no-face still image, and of no other frame fixture', () => {
    expect(committed.fixtures.filter((f) => f.purpose !== undefined).map((f) => [f.id, f.purpose])).toEqual([['synthetic/checkerboard', NO_FACE_PURPOSE]]);
  });

  it('gives byte-identical PNGs on two runs, equal to the committed SHA-256s', () => {
    for (const fixture of committed.fixtures) {
      fixture.frames.forEach((frame, index) => {
        const a = readFileSync(join(first, ...frame.split('/')));
        const b = readFileSync(join(second, ...frame.split('/')));
        expect(Buffer.compare(a, b)).toBe(0);
        expect(sha256Hex(a)).toBe(fixture.sha256[index]);
        expect(sha256Hex(readFileSync(join(committedDir, ...frame.split('/'))))).toBe(fixture.sha256[index]);
      });
    }
  });

  it('writes the same synthetic.json as the committed one', () => {
    expect(readFileSync(join(first, 'synthetic.json'), 'utf8')).toBe(readFileSync(join(committedDir, 'synthetic.json'), 'utf8'));
  });

  it('uses synthetic/<name> IDs', () => {
    for (const fixture of committed.fixtures) expect(fixture.id).toMatch(/^synthetic\/[a-z0-9-]+$/);
  });
});
