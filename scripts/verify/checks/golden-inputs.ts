// Reads the committed golden files and hashes the private assets on disk, for golden-preflight
// and the on-device golden checks.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FixtureManifest, ModelsLock, ReferenceFile } from '@facebreak/core';
import { parseFixtureManifest, parseModelsLock, parseReferenceFile } from '@facebreak/core';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/**
 * Reference sets (research A-49, A-50). Face crops differ between ML Kit builds, so each device
 * kind that runs golden checks can have its own set:
 * - `default` (golden/references/): recorded from the native app on an arm64 phone.
 * - `x86_64` (golden/references/x86_64/): pipeline references from the native app on an x86_64
 *   emulator, for CI's Android emulator.
 * - `ios` (golden/references/ios/): pipeline references from this app on CI's iOS simulator.
 *   There is no native iOS app, and ML Kit for iOS is a different detector, so this set guards
 *   against drift rather than proving parity.
 * A file in a non-default set overrides the default file for the same model and level; the
 * default file is used where the set has none. Model level always uses the default (native) set.
 */
export type ReferenceSet = 'default' | 'x86_64' | 'ios';
export const REFERENCE_SETS: readonly ReferenceSet[] = ['default', 'x86_64', 'ios'];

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

/** The set to compare a device against: its own set when committed, else the default. */
export function referenceSetFor(repoRoot: string, device: { platform: 'android' | 'ios'; abi?: string | undefined }): ReferenceSet {
  const own: ReferenceSet | undefined = device.platform === 'ios' ? 'ios' : device.abi === 'x86_64' ? 'x86_64' : undefined;
  return own && hasReferenceSet(repoRoot, own) ? own : 'default';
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
  const key = (r: ReferenceFile) => `${r.model}/${r.level}`;
  for (const set of REFERENCE_SETS.filter((s) => s !== 'default' && hasReferenceSet(repoRoot, s))) {
    const own = readReferences(repoRoot, lock, set);
    const overridden = new Set(own.map(key));
    referenceSets[set] = [...own, ...(referenceSets.default ?? []).filter((r) => !overridden.has(key(r)))];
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
