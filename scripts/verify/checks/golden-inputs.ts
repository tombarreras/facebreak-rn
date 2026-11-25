// Reads the committed golden files and hashes the private assets on disk, for golden-preflight
// and the on-device golden checks.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FixtureManifest, ModelsLock, ReferenceFile } from '@facebreak/core';
import { parseFixtureManifest, parseModelsLock, parseReferenceFile } from '@facebreak/core';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export interface GoldenInputs {
  readonly lock: ModelsLock;
  readonly manifest: FixtureManifest;
  readonly references: ReferenceFile[];
}

export function readReferences(repoRoot: string, lock: ModelsLock): ReferenceFile[] {
  const references: ReferenceFile[] = [];
  for (const level of ['model', 'pipeline'] as const) {
    const dir = join(repoRoot, 'golden', 'references', level);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      const value = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { model?: string };
      const labels = lock.models.find((m) => m.name === value.model)?.labels;
      references.push(parseReferenceFile(value, labels));
    }
  }
  return references;
}

export function readGoldenFiles(repoRoot: string): GoldenInputs {
  const read = (file: string) => JSON.parse(readFileSync(join(repoRoot, 'golden', file), 'utf8')) as unknown;
  const lock = parseModelsLock(read('models.lock.json'));
  const manifest = parseFixtureManifest(read('fixtures.manifest.json'));
  return { lock, manifest, references: readReferences(repoRoot, lock) };
}

export function hashModels(repoRoot: string, lock: ModelsLock): Record<string, string | undefined> {
  return Object.fromEntries(
    lock.models.map((m) => {
      const path = join(repoRoot, 'assets', 'models', m.fileName);
      return [m.name, existsSync(path) ? sha256(readFileSync(path)) : undefined];
    }),
  );
}

export function hashFixtures(repoRoot: string, manifest: FixtureManifest): Record<string, string | undefined> {
  return Object.fromEntries(
    manifest.fixtures.map((f) => {
      const path = join(repoRoot, 'fixtures', 'private', ...f.file.split('/'));
      return [f.id, existsSync(path) ? sha256(readFileSync(path)) : undefined];
    }),
  );
}
