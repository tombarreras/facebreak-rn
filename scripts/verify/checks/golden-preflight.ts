// golden-preflight (research A-4; FR-012, FR-013): the models, fixtures and references are present
// and match their checksums, the references are not stale, and the core input tensors match the
// native recorder's (the `golden` Jest project, tests/golden/). It never skips.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { MeasuredStill, PreflightFinding, StillProperty } from '@facebreak/core';
import { approvalFindings, CENSUS_RULES_ENABLED, censusFindings, pipelineMinimumFindings, preflight, stillPropertyProblem } from '@facebreak/core';
import sharp from 'sharp';

import type { CheckContext, CheckOutcome } from '../types.ts';
import type { GoldenInputs } from './golden-inputs.ts';
import { hashFixtures, hashModels, readGoldenFiles } from './golden-inputs.ts';
import { firstJestFailure } from './parsers.ts';
import { exited, nodeTool, TEN_MINUTES } from './tool.ts';

export interface GoldenPreflightDeps {
  /** Set to false to skip the input-parity Jest project (tests of this runner only). */
  readonly runParity?: boolean;
  /** 009's census and pipeline-minimum rules (default: CENSUS_RULES_ENABLED). */
  readonly censusRules?: boolean;
}

/** 009's manifest-wide rules: approvals always; census and minimums once switched on. */
export function manifestFindings(inputs: Pick<GoldenInputs, 'manifest' | 'referenceSets'>, censusRules: boolean): PreflightFinding[] {
  const findings = approvalFindings(inputs.manifest);
  if (censusRules) {
    findings.push(...pipelineMinimumFindings(inputs.manifest));
    findings.push(...censusFindings(inputs.manifest, inputs.referenceSets));
  }
  return findings;
}

/** Measures a still image with sharp (009 R-11): EXIF orientation, pixels, alpha, whether it decodes. */
export async function measureStill(bytes: Uint8Array): Promise<MeasuredStill> {
  try {
    const image = sharp(bytes);
    const meta = await image.metadata();
    await image.raw().toBuffer();
    return {
      decodable: true,
      ...(meta.orientation !== undefined ? { orientation: meta.orientation } : {}),
      pixels: (meta.width ?? 0) * (meta.height ?? 0),
      alpha: meta.hasAlpha === true,
    };
  } catch {
    return { decodable: false };
  }
}

interface StillEntry {
  readonly id: string;
  readonly path: string;
  readonly property: StillProperty;
  readonly sha256?: string;
  readonly sharesFileWith?: string;
}

/** The committed synthetic stills and the private still fixtures of the manifest. */
function stillEntries(repoRoot: string, inputs: Pick<GoldenInputs, 'manifest'>): StillEntry[] {
  const entries: StillEntry[] = [];
  const syntheticJson = join(repoRoot, 'fixtures', 'synthetic', 'synthetic.json');
  if (existsSync(syntheticJson)) {
    const synthetic = JSON.parse(readFileSync(syntheticJson, 'utf8')) as { stills?: { id: string; file: string; sha256: string; property: StillProperty }[] };
    for (const still of synthetic.stills ?? []) {
      entries.push({ id: still.id, path: join(repoRoot, 'fixtures', 'synthetic', ...still.file.split('/')), property: still.property, sha256: still.sha256 });
    }
  }
  for (const fixture of inputs.manifest.fixtures) {
    if (fixture.level !== 'still' || !fixture.property) continue;
    entries.push({
      id: fixture.id,
      path: join(repoRoot, 'fixtures', 'private', ...fixture.file.split('/')),
      property: fixture.property,
      ...(fixture.sharesFileWith ? { sharesFileWith: fixture.sharesFileWith } : {}),
    });
  }
  return entries;
}

/**
 * still-property (009 FR-028): each still fixture has its checksum (synthetic) and its declared
 * property. A missing private file is reported by the checksum pass. `faces` comes from the census
 * of the pipeline fixture that shares the file, on every reference set, once the census rules are on.
 */
export async function stillFindings(repoRoot: string, inputs: Pick<GoldenInputs, 'manifest' | 'referenceSets'>, censusRules: boolean): Promise<PreflightFinding[]> {
  const findings: PreflightFinding[] = [];
  for (const entry of stillEntries(repoRoot, inputs)) {
    if (!existsSync(entry.path)) {
      if (entry.sha256) findings.push({ reason: 'fixture-missing', subject: entry.id, message: `${entry.id}: ${entry.path} is missing; run npm run fixtures:synthetic` });
      continue;
    }
    const bytes = readFileSync(entry.path);
    if (entry.sha256 && createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
      findings.push({ reason: 'fixture-checksum-mismatch', subject: entry.id, message: `${entry.id} does not match the checksum in fixtures/synthetic/synthetic.json; run npm run fixtures:synthetic` });
      continue;
    }
    if ('faces' in entry.property) {
      if (!censusRules) continue;
      const wanted = entry.property.faces;
      const counts = Object.values(inputs.referenceSets).flatMap((set) =>
        (set ?? []).filter((r) => r.level === 'pipeline').flatMap((r) => r.outputs.filter((o) => o.fixtureId === entry.sharesFileWith).map((o) => o.faceCount)),
      );
      const wrong = counts.find((c) => c !== wanted);
      const faces = counts.length === 0 || counts.includes(undefined) ? undefined : (wrong ?? counts[0]);
      const problem = stillPropertyProblem(entry.id, entry.property, { decodable: true, ...(faces !== undefined ? { faces } : {}) });
      if (problem) findings.push({ reason: 'still-property', subject: entry.id, message: problem });
      continue;
    }
    const problem = stillPropertyProblem(entry.id, entry.property, await measureStill(bytes));
    if (problem) findings.push({ reason: 'still-property', subject: entry.id, message: problem });
  }
  return findings;
}

export async function goldenPreflight(ctx: CheckContext, deps: GoldenPreflightDeps = {}): Promise<CheckOutcome> {
  let inputs;
  try {
    inputs = readGoldenFiles(ctx.repoRoot);
  } catch (error) {
    return { status: 'fail', reason: `golden files invalid or missing: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}` };
  }
  const modelHashes = hashModels(ctx.repoRoot, inputs.lock);
  const fixtureHashes = hashFixtures(ctx.repoRoot, inputs.manifest);
  // Every committed reference set must be complete and current, not only the one this host uses.
  const findings = Object.entries(inputs.referenceSets).flatMap(([set, references]) =>
    preflight({ ...inputs, references, modelHashes, fixtureHashes }).map((f) =>
      set === 'default' ? f : { ...f, message: `[${set} references] ${f.message}` },
    ),
  );
  const censusRules = deps.censusRules ?? CENSUS_RULES_ENABLED;
  findings.push(...manifestFindings(inputs, censusRules));
  findings.push(...(await stillFindings(ctx.repoRoot, inputs, censusRules)));
  for (const finding of findings) ctx.log(`[golden-preflight] ${finding.reason}: ${finding.message}\n`);
  const first = findings[0];
  if (first) {
    const more = findings.length > 1 ? ` (+${findings.length - 1} more)` : '';
    return { status: 'fail', reason: `${first.message}${more}` };
  }
  if (deps.runParity === false) return { status: 'pass' };

  const junitDir = join(ctx.artifactsDir, 'verify', 'junit-golden');
  const result = await ctx.run(process.execPath, [nodeTool(ctx.repoRoot, 'jest/bin/jest.js'), '--selectProjects', 'golden', '--ci'], {
    timeoutMs: TEN_MINUTES,
    env: { ...ctx.env, JEST_JUNIT_OUTPUT_DIR: junitDir },
  });
  if (result.exitCode === 0) return { status: 'pass' };
  const junit = join(junitDir, 'jest.xml');
  const failure = existsSync(junit) ? firstJestFailure(readFileSync(junit, 'utf8')) : undefined;
  return {
    status: 'fail',
    reason: failure ? `input parity: ${failure.fullName}: ${failure.message}` : `input parity tests ${exited(result.exitCode, result.timedOut, result.spawnError)}`,
  };
}
