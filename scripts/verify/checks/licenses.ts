// licenses (007 contracts/licenses-build.md § Verify check; FR-050, FR-053): runs the licence
// generator in js-only mode, which also checks that every asset and model has exactly one
// attribution. Fails naming the first offender. Fast: no build, so it runs in verify:fast and CI static.
import { join } from 'node:path';

import type { CheckContext, CheckOutcome } from '../types.ts';
import { exited } from './tool.ts';

const TIMEOUT_MS = 2 * 60_000;

/** The offenders the generator listed (`  - <component>` lines), in order. */
export function licenceOffenders(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => /^ {2}- (.+)$/.exec(line)?.[1]?.trim())
    .filter((name): name is string => name !== undefined && name !== '');
}

export async function licenses(ctx: CheckContext): Promise<CheckOutcome> {
  const script = join(ctx.repoRoot, 'scripts', 'licenses', 'generate.ts');
  const result = await ctx.run(process.execPath, [script, '--platform', 'js-only'], { timeoutMs: TIMEOUT_MS });
  if (result.exitCode === 0) return { status: 'pass' };
  const offenders = licenceOffenders(result.output);
  if (offenders.length > 0) {
    return { status: 'fail', reason: `no identifiable licence or attribution: ${offenders[0]}${offenders.length > 1 ? ` (and ${offenders.length - 1} more)` : ''}`, details: offenders };
  }
  return { status: 'fail', reason: `licence generator ${exited(result.exitCode, result.timedOut, result.spawnError)}` };
}
