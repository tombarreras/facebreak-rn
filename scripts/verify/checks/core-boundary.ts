// core-boundary: dependency-cruiser with .dependency-cruiser.cjs over packages/core (research §8).
import { join } from 'node:path';

import type { CheckContext, CheckOutcome } from '../types.ts';
import { firstDepcruiseViolation } from './parsers.ts';
import { exited, TEN_MINUTES } from './tool.ts';

export async function coreBoundary(ctx: CheckContext): Promise<CheckOutcome> {
  const script = join(ctx.repoRoot, 'scripts', 'verify', 'checks', 'cruise-core.ts');
  const result = await ctx.run(process.execPath, [script, ctx.repoRoot], { timeoutMs: TEN_MINUTES });
  if (result.exitCode !== 0) {
    return { status: 'fail', reason: `dependency-cruiser ${exited(result.exitCode, result.timedOut, result.spawnError)}` };
  }
  const start = result.output.indexOf('[');
  let violations: unknown[];
  try {
    violations = JSON.parse(result.output.slice(start)) as unknown[];
  } catch {
    return { status: 'fail', reason: 'could not read the dependency-cruiser result' };
  }
  if (violations.length === 0) return { status: 'pass' };
  return { status: 'fail', reason: firstDepcruiseViolation(violations) ?? `${violations.length} violation(s)` };
}
