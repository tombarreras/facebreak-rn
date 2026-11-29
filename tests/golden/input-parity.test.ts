// Preprocessing parity (research §5.2, A-5): for every model-level fixture, the core input tensor's
// SHA-256 must equal the one the native recorder wrote into golden/references/model/*.json.
// Missing private fixtures or references fail with the fix; they never skip. Runs in the `golden`
// Jest project from the golden-preflight check (research A-37).
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { buildInputTensor, decodePngToRgba, inputSha256 } from '@facebreak/core';

import { readGoldenFiles } from '../../scripts/verify/checks/golden-inputs.ts';

const repoRoot = resolve(__dirname, '..', '..');
const { manifest, references } = readGoldenFiles(repoRoot);
const modelFixtures = manifest.fixtures.filter((f) => f.level === 'model');

describe('input tensor parity with the native recorder', () => {
  it('has model-level references to compare with', () => {
    const recorded = references.filter((r) => r.level === 'model');
    if (recorded.length === 0) {
      throw new Error('golden/references/model/ has no reference files: record them with npm run golden:record (research §5.4)');
    }
  });

  it.each(modelFixtures.map((f) => [f.id, f] as const))('%s matches the native input hash', (_id, fixture) => {
    const path = join(repoRoot, 'fixtures', 'private', ...fixture.file.split('/'));
    if (!existsSync(path)) throw new Error(`fixtures/private/${fixture.file} is missing: run npm run assets:fetch`);
    const model = fixture.models[0];
    const reference = references.find((r) => r.level === 'model' && r.model === model);
    const expected = reference?.outputs.find((o) => o.fixtureId === fixture.id)?.inputSha256;
    if (!expected) throw new Error(`no recorded input hash for ${fixture.id} in golden/references/model/${model}.json: run npm run golden:record`);
    const actual = inputSha256(buildInputTensor(decodePngToRgba(new Uint8Array(readFileSync(path)))));
    expect(actual).toBe(expected);
  });
});
