// golden-preflight (FR-012, FR-013; research A-4): models, fixtures and references are present,
// match their checksums, and the references are not stale. It never skips: a missing input is a
// finding, never "not run".
import { MODEL_NAMES } from '../models/model-names.ts';
import type { GoldenReason } from './comparator.ts';
import type { FixtureManifest, ModelsLock, ReferenceFile } from './schemas.ts';
import { MIN_MODEL_FIXTURES } from './schemas.ts';

export const FETCH_HINT = 'models unavailable: run npm run assets:fetch (needs read access to tombarreras/faces-ml-models; see README)';
export const RECORD_HINT = 'reference is stale: regenerate with npm run golden:record';

export interface PreflightFinding {
  readonly reason: GoldenReason;
  /** The file or entry concerned. */
  readonly subject: string;
  readonly message: string;
}

export interface PreflightInput {
  readonly lock: ModelsLock;
  readonly manifest: FixtureManifest;
  /** Every reference file found under golden/references/. */
  readonly references: readonly ReferenceFile[];
  /** SHA-256 of each model file on disk by model name; undefined when the file is missing. */
  readonly modelHashes: Readonly<Record<string, string | undefined>>;
  /** SHA-256 of each fixture file on disk by fixture ID; undefined when the file is missing. */
  readonly fixtureHashes: Readonly<Record<string, string | undefined>>;
}

export function preflight(input: PreflightInput): PreflightFinding[] {
  const findings: PreflightFinding[] = [];
  const { lock, manifest, references, modelHashes, fixtureHashes } = input;

  for (const model of lock.models) {
    const actual = modelHashes[model.name];
    const subject = `assets/models/${model.fileName}`;
    if (actual === undefined) {
      findings.push({ reason: 'model-missing', subject, message: `${subject} is missing; ${FETCH_HINT}` });
    } else if (actual !== model.sha256) {
      findings.push({
        reason: 'model-checksum-mismatch',
        subject,
        message: `${subject} has SHA-256 ${actual.slice(0, 12)}, the lock expects ${model.sha256.slice(0, 12)}; ${FETCH_HINT}`,
      });
    }
  }

  for (const fixture of manifest.fixtures) {
    const actual = fixtureHashes[fixture.id];
    const subject = `fixtures/private/${fixture.file}`;
    if (actual === undefined) {
      findings.push({ reason: 'fixture-missing', subject, message: `${subject} (${fixture.id}) is missing; ${FETCH_HINT}` });
    } else if (actual !== fixture.sha256) {
      findings.push({
        reason: 'fixture-checksum-mismatch',
        subject,
        message: `${subject} (${fixture.id}) does not match the manifest checksum; ${FETCH_HINT}`,
      });
    }
  }

  for (const name of MODEL_NAMES) {
    const count = manifest.fixtures.filter((f) => f.level === 'model' && f.models.includes(name)).length;
    if (count < MIN_MODEL_FIXTURES) {
      findings.push({
        reason: 'too-few-fixtures',
        subject: name,
        message: `${name} has ${count} model-level fixtures; at least ${MIN_MODEL_FIXTURES} are required (SC-002): run npm run fixtures:select`,
      });
    }
  }

  const fixtureIds = new Set(manifest.fixtures.map((f) => f.id));
  for (const reference of references) {
    const subject = `golden/references/${reference.level}/${reference.model}.json`;
    const locked = lock.models.find((m) => m.name === reference.model);
    if (locked && locked.sha256 !== reference.modelSha256) {
      findings.push({
        reason: 'stale-reference',
        subject,
        message: `${subject} was recorded with model ${reference.modelSha256.slice(0, 12)}, the lock has ${locked.sha256.slice(0, 12)}; ${RECORD_HINT}`,
      });
    }
    for (const output of reference.outputs) {
      if (!fixtureIds.has(output.fixtureId)) {
        findings.push({ reason: 'unknown-fixture', subject, message: `${subject} refers to ${output.fixtureId}, which is not in the fixture manifest` });
      }
    }
  }
  findings.push(...referenceCoverage(manifest, references));
  return findings;
}

/**
 * Every manifest fixture must be in the reference for its model and level (FR-008, FR-010,
 * FR-012), so neither level can pass by comparing nothing. A model-level reference is always
 * required; a pipeline-level reference is required for each model the manifest lists pipeline
 * fixtures for (models without pipeline originals have none, research A-7).
 */
export function referenceCoverage(manifest: FixtureManifest, references: readonly ReferenceFile[]): PreflightFinding[] {
  const findings: PreflightFinding[] = [];
  for (const level of ['model', 'pipeline'] as const) {
    for (const name of MODEL_NAMES) {
      const expected = manifest.fixtures.filter((f) => f.level === level && f.models.includes(name)).map((f) => f.id);
      const subject = `golden/references/${level}/${name}.json`;
      const reference = references.find((r) => r.model === name && r.level === level);
      if (!reference) {
        if (level === 'model' || expected.length > 0) {
          const listed = expected.length > 0 ? ` (the manifest lists ${expected.length} ${level}-level fixtures for ${name})` : '';
          findings.push({ reason: 'stale-reference', subject, message: `${subject} is missing${listed}: record the references with npm run golden:record` });
        }
        continue;
      }
      const recorded = new Set(reference.outputs.map((o) => o.fixtureId));
      const missing = expected.filter((id) => !recorded.has(id));
      if (missing.length > 0) {
        const shown = missing.slice(0, 3).join(', ') + (missing.length > 3 ? ` (+${missing.length - 3} more)` : '');
        findings.push({ reason: 'stale-reference', subject, message: `${subject} has no output for manifest fixture ${shown}; ${RECORD_HINT}` });
      }
    }
  }
  return findings;
}
