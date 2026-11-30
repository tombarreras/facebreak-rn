// golden-preflight (FR-012, FR-013; research A-4): models, fixtures and references are present,
// match their checksums, and the references are not stale. It never skips: a missing input is a
// finding, never "not run".
import { MODEL_NAMES } from '../models/model-names.ts';
import type { GoldenReason } from './comparator.ts';
import type { FixtureManifest, ModelsLock, ReferenceFile } from './schemas.ts';
import { MIN_MODEL_FIXTURES } from './schemas.ts';
import { activePipelineFixtures, censusProblem, isClearMultiFace, isNearTie, MIN_PIPELINE_FIXTURES, pipelineFixtureCount } from './census.ts';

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
      // Excluded pipeline fixtures (near-ties) and still fixtures take part in no golden test (009).
      const expected = manifest.fixtures.filter((f) => f.level === level && f.pipelineExcluded === undefined && f.models.includes(name)).map((f) => f.id);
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

/**
 * 009's census and minimum rules (contracts/golden-amendments.md, "Preflight additions"). They are
 * switched on in the same commit that adds the re-recorded references with a census and the new
 * pipeline fixtures (tasks T057, T074, T079), so main never sees a failing preflight.
 */
export const CENSUS_RULES_ENABLED = false;

export const RERECORD_HINT = 're-record (README, Golden tests)';

function pipelineFile(set: string, model: string): string {
  return set === 'default' ? `golden/references/pipeline/${model}.json` : `golden/references/${set}/pipeline/${model}.json`;
}

/** Every fixture has an approver, its own or the manifest's (009 FR-022). */
export function approvalFindings(manifest: FixtureManifest): PreflightFinding[] {
  return manifest.fixtures
    .filter((f) => (f.approvedBy !== undefined ? f.approvedBy : manifest.approvedBy) === null)
    .map((f) => ({ reason: 'unapproved-fixture' as const, subject: f.id, message: `${f.id} has no approver` }));
}

/** Each model has at least its minimum of non-excluded pipeline fixtures (009 FR-019, FR-026). */
export function pipelineMinimumFindings(manifest: FixtureManifest): PreflightFinding[] {
  return MODEL_NAMES.flatMap((name) => {
    const count = pipelineFixtureCount(manifest, name);
    const min = MIN_PIPELINE_FIXTURES[name];
    return count >= min
      ? []
      : [
          {
            reason: 'too-few-pipeline-fixtures' as const,
            subject: name,
            message: `${name} has ${count} pipeline-level fixtures; at least ${min} are required: run npm run fixtures:select -- --models ${name}`,
          },
        ];
  });
}

/**
 * Census rules over every reference set (009 FR-014 - FR-016): every pipeline output has a
 * consistent census; no active pipeline fixture is a near-tie on any set; at least one active
 * pipeline fixture is clearly multi-face on every set.
 */
export function censusFindings(manifest: FixtureManifest, referenceSets: Readonly<Record<string, readonly ReferenceFile[]>>): PreflightFinding[] {
  const findings: PreflightFinding[] = [];
  const active = new Set(activePipelineFixtures(manifest).map((f) => f.id));
  const sets = Object.entries(referenceSets);
  const nearTies = new Set<string>();
  for (const [set, references] of sets) {
    for (const reference of references.filter((r) => r.level === 'pipeline')) {
      const file = pipelineFile(set, reference.model);
      for (const output of reference.outputs) {
        const problem = censusProblem(output);
        if (problem) {
          findings.push({ reason: 'census-missing', subject: file, message: `${file} has no face census for ${output.fixtureId} (${problem}); ${RERECORD_HINT}` });
          continue;
        }
        const areas = output.faceAreas ?? [];
        const key = `${output.fixtureId}@${set}`;
        if (active.has(output.fixtureId) && isNearTie(areas) && !nearTies.has(key)) {
          nearTies.add(key);
          findings.push({
            reason: 'near-tie',
            subject: output.fixtureId,
            message: `${output.fixtureId} is a near-tie on ${set}: faces ${areas[0] ?? 0} and ${areas[1] ?? 0} px² are within 5%; exclude it or select another photo`,
          });
        }
      }
    }
  }
  const clearEverywhere = [...active].some((id) =>
    sets.every(([, references]) => {
      const outputs = references.filter((r) => r.level === 'pipeline').flatMap((r) => r.outputs.filter((o) => o.fixtureId === id));
      return outputs.length > 0 && outputs.every((o) => isClearMultiFace(o.faceAreas ?? []));
    }),
  );
  if (sets.length > 0 && !clearEverywhere) {
    findings.push({ reason: 'no-multi-face', subject: 'golden/fixtures.manifest.json', message: 'no pipeline fixture has a largest face ≥ 20% larger than the next on every platform' });
  }
  return findings;
}
