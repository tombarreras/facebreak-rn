// lint: eslint . --max-warnings 0.
import type { CheckContext, CheckOutcome } from '../types.ts';
import { firstEslintProblem } from './parsers.ts';
import { exited, nodeTool, TEN_MINUTES } from './tool.ts';

export async function lint(ctx: CheckContext): Promise<CheckOutcome> {
  const result = await ctx.run(
    process.execPath,
    [nodeTool(ctx.repoRoot, 'eslint/bin/eslint.js'), '.', '--max-warnings', '0'],
    { timeoutMs: TEN_MINUTES },
  );
  if (result.exitCode === 0) return { status: 'pass' };
  return {
    status: 'fail',
    reason: firstEslintProblem(result.output, ctx.repoRoot) ?? `eslint ${exited(result.exitCode, result.timedOut, result.spawnError)}`,
  };
}
