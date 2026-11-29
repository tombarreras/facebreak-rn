// Reads the committed golden files and hashes the private assets on disk, for golden-preflight
// and the on-device golden checks.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FixtureManifest, ModelsLock, ReferenceFile } from '@facebreak/core';
import { parseFixtureManifest, parseModelsLock, parseReferenceFile } from '@facebreak/core';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/**
 * Reference sets. Scores differ between CPU architectures by more than the tolerance, so each
 * architecture that runs golden checks has its own set: `default` (golden/references/, recorded
 * on an arm64 phone) and `x86_64` (golden/references/x86_64/, recorded on an x86_64 emulator,
 * for CI). A file in a non-default set overrides the default file for the same model and level;
 * the default file is used where the set has none (x86_64 matches arm64 at model level, but its
 * ML Kit face crops differ, so its set holds only pipeline references).
 */
export type ReferenceSet = 'default' | 'x86_64';
export const REFERENCE_SETS: readonly ReferenceSet[] = ['default', 'x86_64'];

function referenceDir(repoRoot: string, set: ReferenceSet): string {
  return set === 'default' ? join(repoRoot, 'golden', 'references') : join(repoRoot, 'golden', 'references', set);
}

/** Whether the set has any reference files committed. */
export function hasReferenceSet(repoRoot: string, set: ReferenceSet): boolean {
  return ['model', 'pipeline'].some((level) => {
    const dir = join(referenceDir(repoRoot, set), level);
    return existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.json'));
  });
}

/** The set to compare a device with this ABI against: its own set when committed, else the default. */
export function referenceSetFor(repoRoot: string, abi: string | undefined): ReferenceSet {
  return abi === 'x86_64' && hasReferenceSet(repoRoot, 'x86_64') ? 'x86_64' : 'default';
}

export interface GoldenInputs {
  readonly lock: ModelsLock;
  readonly manifest: FixtureManifest;
  /** The default set. */
  readonly references: ReferenceFile[];
  /** Every committed set, including the default, each with the default files it falls back to. */
  readonly referenceSets: Readonly<Partial<Record<ReferenceSet, ReferenceFile[]>>>;
}

export function readReferences(repoRoot: string, lock: ModelsLock, set: ReferenceSet = 'default'): ReferenceFile[] {
  const references: ReferenceFile[] = [];
  for (const level of ['model', 'pipeline'] as const) {
    const dir = join(referenceDir(repoRoot, set), level);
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
  const referenceSets: Partial<Record<ReferenceSet, ReferenceFile[]>> = { default: readReferences(repoRoot, lock) };
  if (hasReferenceSet(repoRoot, 'x86_64')) {
    const own = readReferences(repoRoot, lock, 'x86_64');
    const key = (r: ReferenceFile) => `${r.model}/${r.level}`;
    const overridden = new Set(own.map(key));
    referenceSets.x86_64 = [...own, ...(referenceSets.default ?? []).filter((r) => !overridden.has(key(r)))];
  }
  return { lock, manifest, references: referenceSets.default ?? [], referenceSets };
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
