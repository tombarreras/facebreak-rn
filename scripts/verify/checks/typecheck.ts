// typecheck: tsc -b over the app, packages/core, scripts and tests.
import type { CheckContext, CheckOutcome } from '../types.ts';
import { firstTscError } from './parsers.ts';
import { exited, nodeTool, TEN_MINUTES } from './tool.ts';

export async function typecheck(ctx: CheckContext): Promise<CheckOutcome> {
  const result = await ctx.run(process.execPath, [nodeTool(ctx.repoRoot, 'typescript/bin/tsc'), '-b', '--pretty', 'false'], {
    timeoutMs: TEN_MINUTES,
  });
  if (result.exitCode === 0) return { status: 'pass' };
  return { status: 'fail', reason: firstTscError(result.output) ?? `tsc ${exited(result.exitCode, result.timedOut, result.spawnError)}` };
}
