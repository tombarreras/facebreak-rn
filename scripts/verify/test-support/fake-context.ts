// A CheckContext for runner tests: commands are answered by a fake instead of being spawned.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

import type { CheckId, CiJob } from '@facebreak/core';

import type { HostDetails } from '../host.ts';
import type { CommandOptions, CommandResult } from '../run-command.ts';
import type { CheckContext } from '../types.ts';

export interface RecordedCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly options: Partial<Omit<CommandOptions, 'logPath'>>;
}

export type FakeCommand = (command: RecordedCommand) => Partial<CommandResult> | Promise<Partial<CommandResult>>;

export function result(partial: Partial<CommandResult> = {}): CommandResult {
  const output = partial.output ?? '';
  return { exitCode: 0, durationMs: 1, output, tail: output, timedOut: false, ...partial };
}

export function fakeContext(options: {
  readonly id: CheckId;
  readonly repoRoot: string;
  readonly answer?: FakeCommand;
  readonly env?: NodeJS.ProcessEnv;
  readonly host?: HostDetails;
  readonly job?: CiJob;
}): CheckContext & { readonly commands: RecordedCommand[] } {
  const artifactsDir = join(options.repoRoot, 'artifacts');
  const logPath = join(artifactsDir, 'verify', `${options.id}.log`);
  mkdirSync(dirname(logPath), { recursive: true });
  const commands: RecordedCommand[] = [];
  const env = options.env ?? {};
  return {
    id: options.id,
    repoRoot: options.repoRoot,
    artifactsDir,
    logPath,
    logRelPath: `artifacts/verify/${options.id}.log`,
    host: options.host ?? { os: 'linux', iosAvailable: false, androidAvailable: true, androidSdk: '/sdk' },
    mode: 'full',
    env,
    ci: Boolean(env.CI),
    ...(options.job ? { job: options.job } : {}),
    commands,
    log: (text) => appendFileSync(logPath, text),
    rel: (path) => relative(options.repoRoot, path).split(sep).join('/'),
    run: async (command, args, runOptions = {}) => {
      const recorded = { command, args, options: runOptions };
      commands.push(recorded);
      return result(options.answer ? await options.answer(recorded) : {});
    },
  };
}
