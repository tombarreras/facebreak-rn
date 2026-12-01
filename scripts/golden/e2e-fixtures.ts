// `npm run golden:e2e-fixtures` (009 FR-025, A-17): prints, per model, the pipeline fixtures whose top
// label is stable enough for end-to-end flows: not excluded, and a top-label margin above 0.02 in
// every committed reference set. Margins are derived from the recorded scores, never stored.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FixtureManifest, ReferenceFile } from '@facebreak/core';
import { E2E_MARGIN, e2eFixtures, MODEL_NAMES } from '@facebreak/core';

import { readGoldenFiles } from '../verify/checks/golden-inputs.ts';

/** One line per model: `<Model>: <fixture ids>` or `<Model>: none`. */
export function e2eFixtureLines(manifest: FixtureManifest, referenceSets: readonly (readonly ReferenceFile[])[]): string[] {
  return MODEL_NAMES.map((model) => {
    const ids = e2eFixtures(manifest, referenceSets, model);
    return `${model}: ${ids.length > 0 ? ids.join(', ') : 'none'}`;
  });
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const inputs = readGoldenFiles(repoRoot);
  const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
  console.log(`golden:e2e-fixtures: pipeline fixtures with a top-label margin above ${E2E_MARGIN} in every reference set (${Object.keys(inputs.referenceSets).join(', ')})`);
  for (const line of e2eFixtureLines(inputs.manifest, sets)) console.log(line);
}
