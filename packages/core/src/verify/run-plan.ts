// Which checks a verify run executes (contracts/verify-cli.md; data-model.md VerifyRun).
import type { CheckId, CiJob, DevicePlatform, VerifyMode } from './check-ids.ts';
import { CHECKS, CI_JOB_PLATFORM, CI_JOBS, isCheckId, isCiJob } from './check-ids.ts';
import type { CheckResult, HostInfo } from './check-result.ts';

export type Host = HostInfo;

export interface VerifyRun {
  readonly mode: VerifyMode;
  /** True only for a full run of every check: the run that can decide "done". */
  readonly gate: boolean;
  readonly only?: readonly CheckId[];
  /** The CI job whose checks the run executes (`--job`). */
  readonly job?: CiJob;
  readonly platform?: DevicePlatform;
  readonly host: Host;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly checks: readonly CheckResult[];
  readonly exitCode: 0 | 1;
}

export type PlanStep = { readonly id: CheckId; readonly action: 'run' } | { readonly id: CheckId; readonly action: 'skip'; readonly reason: string };

export interface RunPlan {
  readonly mode: VerifyMode;
  readonly gate: boolean;
  readonly only?: readonly CheckId[];
  /** The CI job whose checks the run executes (`--job`). */
  readonly job?: CiJob;
  readonly platform?: DevicePlatform;
  readonly steps: readonly PlanStep[];
}

export interface PlanOptions {
  readonly mode: VerifyMode;
  readonly host: Host;
  readonly only?: readonly string[];
  /** A CI job name (`--job`): selects that job's checks, in full mode, with the job's platform. */
  readonly job?: string;
  readonly platform?: DevicePlatform;
}

/** A problem with the arguments of the verify command (exit code 2). */
export class VerifyArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VerifyArgumentError';
  }
}

export const REASON_FAST_MODE = 'fast mode';
export const REASON_IOS_UNAVAILABLE = 'iOS unavailable on this host';

export function planRun(options: PlanOptions): RunPlan {
  const { host, only } = options;
  let { mode, platform } = options;
  let job: CiJob | undefined;
  if (options.job !== undefined) {
    if (only !== undefined) throw new VerifyArgumentError('--job cannot be combined with --only');
    if (!isCiJob(options.job)) {
      throw new VerifyArgumentError(`unknown CI job "${options.job}"; valid jobs: ${CI_JOBS.join(', ')}`);
    }
    job = options.job;
    const jobPlatform = CI_JOB_PLATFORM[job];
    if (platform !== undefined && jobPlatform !== undefined && platform !== jobPlatform) {
      throw new VerifyArgumentError(`--platform ${platform} does not match --job ${job} (${jobPlatform})`);
    }
    // A CI job runs its checks in full mode, with the job's platform.
    mode = 'full';
    platform = jobPlatform ?? platform;
  }
  let onlyIds: CheckId[] | undefined;
  if (only !== undefined) {
    if (only.length === 0) throw new VerifyArgumentError('--only needs at least one check ID');
    const unknown = only.filter((id) => !isCheckId(id));
    if (unknown.length > 0) {
      throw new VerifyArgumentError(`unknown check ID(s) in --only: ${unknown.join(', ')}`);
    }
    onlyIds = only.filter(isCheckId);
  }

  const steps: PlanStep[] = [];
  for (const check of CHECKS) {
    if (onlyIds && !onlyIds.includes(check.id)) continue;
    if (job && check.ciJob !== job) continue;
    if (job && check.ciJob !== job) continue;
    if (platform && check.platform && check.platform !== platform) continue;
    if (check.macOnly && !host.iosAvailable) {
      steps.push({ id: check.id, action: 'skip', reason: REASON_IOS_UNAVAILABLE });
    } else if (!check.modes.includes(mode)) {
      steps.push({ id: check.id, action: 'skip', reason: REASON_FAST_MODE });
    } else {
      steps.push({ id: check.id, action: 'run' });
    }
  }

  return {
    mode,
    gate: mode === 'full' && onlyIds === undefined && job === undefined && platform === undefined,
    ...(onlyIds ? { only: onlyIds } : {}),
    ...(job ? { job } : {}),
    ...(platform ? { platform } : {}),
    steps,
  };
}
