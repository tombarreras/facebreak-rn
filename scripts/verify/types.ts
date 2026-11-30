// The interface between the verify harness and the check runners.
import type { CheckId, CheckStatus, CiJob, VerifyMode } from '@facebreak/core';

import type { HostDetails } from './host.ts';
import type { CommandOptions, CommandResult } from './run-command.ts';

export interface CheckContext {
  readonly id: CheckId;
  readonly repoRoot: string;
  /** Absolute path of the artifacts/ directory. */
  readonly artifactsDir: string;
  /** Absolute path of artifacts/verify/<id>.log. */
  readonly logPath: string;
  /** Repo-relative path of the log, for `details`. */
  readonly logRelPath: string;
  readonly host: HostDetails;
  readonly mode: VerifyMode;
  readonly env: NodeJS.ProcessEnv;
  /** True when running in CI (`CI` is set). */
  readonly ci: boolean;
  /** The CI job selected with `--job`, if any. */
  readonly job?: CiJob;
  /** Appends text to this check's log. */
  log(text: string): void;
  /** Runs a command with its output streamed to this check's log. */
  run(command: string, args: readonly string[], options?: Partial<Omit<CommandOptions, 'logPath'>>): Promise<CommandResult>;
  /** Converts an absolute path to a repo-relative path with forward slashes. */
  rel(path: string): string;
}

export interface CheckOutcome {
  readonly status: CheckStatus;
  readonly reason?: string;
  readonly details?: readonly string[];
  readonly attempts?: number;
}

export type CheckRunner = (context: CheckContext) => Promise<CheckOutcome>;

export type RunnerRegistry = Partial<Record<CheckId, CheckRunner>>;
