// e2e-android / e2e-ios (FR-014 - FR-016): runs every Maestro flow in e2e/flows/ on the installed
// test build. Maestro missing in full mode is a failure with install instructions (A-19).
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenPlatform } from '@facebreak/core';

import type { Recording } from '../device/recording.ts';
import { combineFlows, MAESTRO_INSTALL_HELP, runFlow } from '../e2e/maestro-runner.ts';
import type { CheckContext, CheckOutcome, CheckRunner } from '../types.ts';

export interface E2eDriver {
  /** Boots or finds the device and installs the test build. */
  prepare(): Promise<void>;
  startRecording(attemptDir: string): Recording;
  /** Environment for maestro (for example ANDROID_SERIAL). */
  readonly maestroEnv?: NodeJS.ProcessEnv;
}

export function listFlows(repoRoot: string): string[] {
  const dir = join(repoRoot, 'e2e', 'flows');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => join(dir, f));
}

/** MAESTRO_BIN, or `maestro` when it runs. */
export async function findMaestro(ctx: CheckContext): Promise<string | undefined> {
  const candidate = ctx.env.MAESTRO_BIN ?? 'maestro';
  const probe = await ctx.run(candidate, ['--version'], { timeoutMs: 60_000, shell: process.platform === 'win32' });
  return probe.exitCode === 0 ? candidate : undefined;
}

export function createE2eCheck(platform: GoldenPlatform, makeDriver: (ctx: CheckContext) => E2eDriver): CheckRunner {
  return async (ctx: CheckContext): Promise<CheckOutcome> => {
    const maestro = await findMaestro(ctx);
    if (!maestro) return { status: 'fail', reason: MAESTRO_INSTALL_HELP };
    const flows = listFlows(ctx.repoRoot);
    if (flows.length === 0) return { status: 'fail', reason: 'no flows found in e2e/flows/' };
    const driver = makeDriver(ctx);
    try {
      await driver.prepare();
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }
    const platformDir = join(ctx.artifactsDir, 'e2e', platform);
    const outcomes = [];
    for (const flow of flows) {
      outcomes.push(
        await runFlow(flow, platformDir, {
          maestro,
          run: (command, args, options) => ctx.run(command, args, { ...options, shell: process.platform === 'win32', env: { ...ctx.env, ...driver.maestroEnv } }),
          startRecording: (dir) => driver.startRecording(dir),
        }),
      );
    }
    for (const o of outcomes) ctx.log(`[e2e-${platform}] ${o.flow}: ${o.status}${o.reason ? ` (${o.reason})` : ''}, ${o.attempts} attempt(s)\n`);
    const combined = combineFlows(outcomes);
    return {
      status: combined.status,
      attempts: combined.attempts,
      ...(combined.reason ? { reason: combined.reason } : {}),
      details: [ctx.rel(combined.dir ?? platformDir)],
    };
  };
}
