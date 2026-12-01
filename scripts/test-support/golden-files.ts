// Writes small but valid golden inputs (lock and manifest) into a temporary repository root, for
// the tests of the asset, fixture and golden scripts.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FixtureManifest, ModelsLock } from '@facebreak/core';
import { CROP_MODES, isPremium, MODEL_NAMES, MODEL_SLUGS, toCanonicalJson } from '@facebreak/core';

export const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');

/** The bytes the fake private repository serves for each path. */
export function fakeRepoFiles(): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const name of MODEL_NAMES) files.set(`${name}.tflite`, Buffer.from(`model ${name}`));
  for (const name of MODEL_NAMES) {
    for (let i = 1; i <= 5; i++) {
      files.set(`facebreak-rn-fixtures/${MODEL_SLUGS[name]}/model-0${i}.png`, Buffer.from(`fixture ${name} ${i}`));
    }
  }
  return files;
}

export function writeGoldenInputs(root: string, files = fakeRepoFiles()): { lock: ModelsLock; manifest: FixtureManifest } {
  const lock: ModelsLock = {
    version: 1,
    source: { repo: 'tombarreras/faces-ml-models', commit: 'c'.repeat(40) },
    models: MODEL_NAMES.map((name) => {
      const bytes = files.get(`${name}.tflite`) ?? Buffer.from('');
      return {
        name,
        fileName: `${name}.tflite`,
        sha256: sha256(bytes),
        sizeBytes: bytes.length,
        cropMode: CROP_MODES[name],
        premium: isPremium(name),
        labels: ['A', 'B'],
      };
    }),
  };
  const fixtures = MODEL_NAMES.flatMap((name) =>
    [1, 2, 3, 4, 5].map((i) => {
      const id = `${MODEL_SLUGS[name]}/model-0${i}`;
      return {
        id,
        level: 'model' as const,
        models: [name],
        origin: { folder: 'x_cropped_test', fileName: `${i}.jpg`, license: 'bing-license-filter-unverified' },
        file: `${id}.png`,
        sha256: sha256(files.get(`facebreak-rn-fixtures/${id}.png`) ?? Buffer.from('')),
        width: 64,
        height: 64,
      };
    }),
  ).sort((a, b) => (a.id < b.id ? -1 : 1));
  const manifest: FixtureManifest = {
    version: 1,
    dataset: 'E:\\mldata',
    selectedAt: '2026-11-25T00:00:00Z',
    // An approved manifest: 009 FR-022 makes an unapproved fixture a preflight failure.
    approvedBy: 'tombarreras',
    privateSource: { repo: 'tombarreras/faces-ml-models', path: 'facebreak-rn-fixtures' },
    fixtures,
  };
  mkdirSync(join(root, 'golden'), { recursive: true });
  writeFileSync(join(root, 'golden', 'models.lock.json'), toCanonicalJson('lock', lock));
  writeFileSync(join(root, 'golden', 'fixtures.manifest.json'), toCanonicalJson('manifest', manifest));
  return { lock, manifest };
}
