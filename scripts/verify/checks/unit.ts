// unit: jest --selectProjects core app tooling --ci, with JUnit output (research A-27).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CheckContext, CheckOutcome } from '../types.ts';
import { firstJestFailure } from './parsers.ts';
import { exited, nodeTool, TEN_MINUTES } from './tool.ts';

export async function unit(ctx: CheckContext): Promise<CheckOutcome> {
  const junit = join(ctx.artifactsDir, 'verify', 'junit', 'jest.xml');
  const result = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'jest/bin/jest.js'), '--selectProjects', 'core', 'app', 'tooling', '--ci'],
    { timeoutMs: TEN_MINUTES, env: { ...ctx.env, JEST_JUNIT_OUTPUT_DIR: join(ctx.artifactsDir, 'verify', 'junit') } },
  );
  if (result.exitCode === 0) return { status: 'pass', details: [ctx.rel(junit)] };
  const failure = existsSync(junit) ? firstJestFailure(readFileSync(junit, 'utf8')) : undefined;
  const reason = failure
    ? `${failure.fullName}${failure.file ? ` (${failure.file})` : ''}: ${failure.message}`
    : `jest ${exited(result.exitCode, result.timedOut, result.spawnError)}`;
  return { status: 'fail', reason, details: existsSync(junit) ? [ctx.rel(junit)] : [] };
}
