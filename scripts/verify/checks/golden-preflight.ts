// golden-preflight (research A-4; FR-012, FR-013): the models, fixtures and references are present
// and match their checksums, the references are not stale, and the core input tensors match the
// native recorder's (the `golden` Jest project, tests/golden/). It never skips.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { preflight } from '@facebreak/core';

import type { CheckContext, CheckOutcome } from '../types.ts';
import { hashFixtures, hashModels, readGoldenFiles } from './golden-inputs.ts';
import { firstJestFailure } from './parsers.ts';
import { exited, nodeTool, TEN_MINUTES } from './tool.ts';

export interface GoldenPreflightDeps {
  /** Set to false to skip the input-parity Jest project (tests of this runner only). */
  readonly runParity?: boolean;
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
