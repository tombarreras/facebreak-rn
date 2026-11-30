// Argument parsing for `npm run verify` (contracts/verify-cli.md, Invocation).
import { parseArgs } from 'node:util';

import type { DevicePlatform, VerifyMode } from '@facebreak/core';

export const USAGE = `Usage:
  npm run verify                               full mode: every check, including device checks
  npm run verify:fast                          fast mode: no device checks
  npm run verify -- --only <id>[,<id>...]      run selected checks (never counts as "done")
  npm run verify -- --platform android|ios     limit device checks to one platform
  npm run verify -- --job <ci-job>             run one CI job's checks (static, android-build,
                                               android, android-16kb, ios) in full mode

Options:
  --fast              fast mode
  --only <ids>        comma-separated check IDs
  --platform <name>   android or ios
  --job <name>        a CI job; cannot be combined with --only
  --help              print this help`;

export interface VerifyArgs {
  readonly mode: VerifyMode;
  readonly only?: readonly string[];
  readonly job?: string;
  readonly platform?: DevicePlatform;
  readonly help: boolean;
}

/** Bad command-line input; the verify command exits with code 2. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export function parseVerifyArgs(argv: readonly string[]): VerifyArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      options: {
        fast: { type: 'boolean', default: false },
        only: { type: 'string' },
        platform: { type: 'string' },
        job: { type: 'string' },
        help: { type: 'boolean', default: false },
      },
      strict: true,
      allowPositionals: false,
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const { fast, only, platform, help, job } = parsed.values;

  let onlyIds: string[] | undefined;
  if (only !== undefined) {
    onlyIds = only
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id !== '');
    if (onlyIds.length === 0) throw new UsageError('--only needs at least one check ID');
  }
  if (job !== undefined) {
    if (only !== undefined) throw new UsageError('--job cannot be combined with --only');
    if (job.trim() === '') throw new UsageError('--job needs a CI job name');
  }
  if (platform !== undefined && platform !== 'android' && platform !== 'ios') {
    throw new UsageError(`--platform must be android or ios (got "${platform}")`);
  }
  return {
    mode: fast ? 'fast' : 'full',
    help: help ?? false,
    ...(onlyIds ? { only: onlyIds } : {}),
    ...(job !== undefined ? { job: job.trim() } : {}),
    ...(platform ? { platform } : {}),
  };
}
