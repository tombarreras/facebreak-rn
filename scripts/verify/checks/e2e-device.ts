// e2e-android (FR-014 - FR-016): runs every Maestro flow in e2e/flows/ on the installed test build.
// e2e-ios runs only the flows tagged `ios` (001 FR-015 as amended; 010 A-52). Maestro missing in full mode is a failure with install instructions (A-19).
// e2e-android-16kb (009 FR-004 - FR-006, contracts/native-16kb.md): the flows tagged `16kb`, on a
// device whose page size is 16384.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { GoldenPlatform, TimingsFile } from '@facebreak/core';
import { parseAllDocuments } from 'yaml';

import type { Recording } from '../device/recording.ts';
import type { FlowOutcome, FlowRunnerDeps } from '../e2e/maestro-runner.ts';
import { combineFlows, flowName, flowTimeoutMs, MAESTRO_INSTALL_HELP, runFlow } from '../e2e/maestro-runner.ts';
import type { CheckContext, CheckOutcome, CheckRunner } from '../types.ts';

export interface E2eDriver {
  /** Boots or finds the device and installs the test build. */
  prepare(): Promise<void>;
  startRecording(attemptDir: string): Recording;
  /** Called once before a flow's retry, e.g. to wait for a device that went offline (010 A-38). */
  beforeRetry?(): Promise<void>;
  /** Called before every flow attempt, e.g. to clear a system dialog covering the app (008 A-53). */
  beforeAttempt?(): Promise<void>;
  /** Environment for maestro (for example ANDROID_SERIAL). */
  readonly maestroEnv?: NodeJS.ProcessEnv;
  /** The device's memory page size in bytes (`getconf PAGE_SIZE`), or undefined if unreadable. */
  pageSize?(): Promise<number | undefined>;
  /** Applies a flow's `# device-setup:` header before it runs (008 T096). */
  applyDeviceSetup?(setup: DeviceSetup): Promise<void>;
  /** Undoes {@link applyDeviceSetup} after the flow, whatever its outcome. */
  resetDeviceSetup?(setup: DeviceSetup): Promise<void>;
}

/**
 * A flow's device state outside the app (008 contracts/test-launch.md § locale-hebrew-per-app): a
 * header line `# device-setup: app-locales=he` sets the app's per-app language before the flow, as a
 * user would in system settings, and resets it afterwards.
 */
export interface DeviceSetup {
  /** Per-app language list, comma-separated BCP 47 tags. */
  readonly appLocales?: readonly string[];
}

const DEVICE_SETUP_LINE = /^#\s*device-setup:(.*)$/m;
const SETUP_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** The `# device-setup:` header of a flow's text, or undefined without one. Throws on an unknown key. */
export function parseDeviceSetup(text: string): DeviceSetup | undefined {
  const line = DEVICE_SETUP_LINE.exec(text)?.[1];
  if (line === undefined) return undefined;
  let appLocales: string[] | undefined;
  for (const pair of line.trim().split(/\s+/).filter(Boolean)) {
    const [key, value = ''] = pair.split('=', 2);
    if (key !== 'app-locales') throw new Error(`device-setup: unknown key "${key ?? ''}" (known: app-locales)`);
    const tags = value.split(',').filter(Boolean);
    if (tags.length === 0 || !tags.every((t) => SETUP_TAG.test(t))) throw new Error(`device-setup: app-locales needs locale tags (got "${value}")`);
    appLocales = tags;
  }
  if (!appLocales) throw new Error('device-setup: the header names no setting');
  return { appLocales };
}

/** The device setup of a flow file. */
export function flowDeviceSetup(flowPath: string): DeviceSetup | undefined {
  return parseDeviceSetup(readFileSync(flowPath, 'utf8'));
}

export interface E2eCheckOptions {
  /** Run only the flows with this tag, with `maestro --include-tags <tag>`. */
  readonly tag?: string;
  /** Artifacts folder under artifacts/e2e/ (default: the platform). */
  readonly dirName?: string;
  /** The device page size the check needs (16384 for the 16 KB lane). */
  readonly pageSize?: number;
  /** The CI job in which a wrong page size is a failure rather than `not-run`. */
  readonly ciJob?: string;
  /** The order to run the flows in (default: by name). */
  readonly order?: (flows: readonly string[]) => string[];
}

/** Flows tagged `16kb` also run in the 16 KB lane (contracts/native-16kb.md). */
export const TAG_16KB = '16kb';
/** The few flows that also run on the iOS simulator (001 FR-015 as amended; 010 A-52). */
export const TAG_IOS = 'ios';
export const PAGE_SIZE_16KB = 16384;
/** artifacts/e2e/<dir>/timings.json (010 contracts/flow-timings.md). */
export const TIMINGS_FILE = 'timings.json';
/** The outcomes so far, rewritten after every flow, so a job stopped mid-run still tells which flows failed (010 A-53). */
export const PROGRESS_FILE = 'progress.json';

/** smoke first, then the other flows, and those that change the device's settings last (010 A-53). */
export function iosFlowOrder(flows: readonly string[]): string[] {
  const rank = (flow: string) => (flowName(flow) === 'smoke' ? 0 : flowDeviceSetup(flow) ? 2 : 1);
  return [...flows].sort((a, b) => rank(a) - rank(b));
}

/**
 * FACEBREAK_E2E_SHARD="k/n": the main Android lane runs as n CI jobs, the k-th running every n-th flow
 * from the k-th, so each job fits the 30-minute limit (001 SC-003; 005 A-40). Undefined when unset.
 */
export function parseShard(value: string | undefined): { index: number; count: number } | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const match = /^(\d+)\/(\d+)$/.exec(value.trim());
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!match || count < 1 || index < 1 || index > count) throw new Error(`FACEBREAK_E2E_SHARD must be k/n with 1 <= k <= n, got ${JSON.stringify(value)}`);
  return { index, count };
}

/** The flows of one shard: every count-th flow, starting at the index-th. */
export function shardFlows(flows: readonly string[], shard: { index: number; count: number } | undefined): string[] {
  return shard ? flows.filter((_, i) => i % shard.count === shard.index - 1) : [...flows];
}

export function listFlows(repoRoot: string): string[] {
  const dir = join(repoRoot, 'e2e', 'flows');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => join(dir, f));
}

/** The `tags` of a flow's config section (the first YAML document). */
export function flowTags(flowPath: string): string[] {
  const [config] = parseAllDocuments(readFileSync(flowPath, 'utf8')).map((d) => d.toJS() as unknown);
  const tags = config && typeof config === 'object' ? (config as { tags?: unknown }).tags : undefined;
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
}

/** MAESTRO_BIN, or `maestro` when it runs. */
export async function findMaestro(ctx: CheckContext): Promise<string | undefined> {
  const candidate = ctx.env.MAESTRO_BIN ?? 'maestro';
  const probe = await ctx.run(candidate, ['--version'], { timeoutMs: 60_000, shell: process.platform === 'win32' });
  return probe.exitCode === 0 ? candidate : undefined;
}

export function createE2eCheck(platform: GoldenPlatform, makeDriver: (ctx: CheckContext) => E2eDriver, options: E2eCheckOptions = {}): CheckRunner {
  return async (ctx: CheckContext): Promise<CheckOutcome> => {
    const maestro = await findMaestro(ctx);
    if (!maestro) return { status: 'fail', reason: MAESTRO_INSTALL_HELP };
    const all = listFlows(ctx.repoRoot);
    let shard: { index: number; count: number } | undefined;
    try {
      // The 16 KB lane is one job; only the main lane is sharded.
      shard = options.tag ? undefined : parseShard(ctx.env.FACEBREAK_E2E_SHARD);
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }
    const selected = options.tag ? all.filter((f) => flowTags(f).includes(options.tag ?? '')) : shardFlows(all, shard);
    const flows = options.order ? options.order(selected) : selected;
    if (shard) ctx.log(`[e2e-${platform}] shard ${shard.index}/${shard.count}: ${flows.length} of ${all.length} flows\n`);
    if (flows.length === 0) return { status: 'fail', reason: options.tag ? `no flows tagged ${options.tag}` : 'no flows found in e2e/flows/' };
    const driver = makeDriver(ctx);
    try {
      await driver.prepare();
    } catch (error) {
      return { status: 'fail', reason: error instanceof Error ? error.message : String(error) };
    }
    if (options.pageSize !== undefined) {
      const actual = driver.pageSize ? await driver.pageSize() : undefined;
      ctx.log(`[e2e-${platform}] getconf PAGE_SIZE = ${actual ?? 'unreadable'}\n`);
      if (actual !== options.pageSize) {
        const label = options.pageSize === PAGE_SIZE_16KB ? '16 KB' : `${options.pageSize}-byte`;
        const reason = `no ${label}-page device (getconf PAGE_SIZE = ${actual ?? 'unreadable'})`;
        // In its CI job the emulator image is chosen for this page size: anything else is a
        // misconfigured image, never a quiet not-run.
        const inCiJob = ctx.ci && options.ciJob !== undefined && ctx.job === options.ciJob;
        return { status: inCiJob ? 'fail' : 'not-run', reason };
      }
    }
    const platformDir = join(ctx.artifactsDir, 'e2e', options.dirName ?? platform);
    const outcomes: FlowOutcome[] = [];
    const flowDeps = (index: number): FlowRunnerDeps => {
      // 010 R-5 option a: on iOS the first flow installs Maestro's XCTest driver; later flows keep it.
      const extraArgs = [...(options.tag ? ['--include-tags', options.tag] : []), ...(platform === 'ios' && index > 0 ? ['--no-reinstall-driver'] : [])];
      return {
        maestro,
        run: (command, args, runOptions) => ctx.run(command, args, { ...runOptions, shell: process.platform === 'win32', env: { ...ctx.env, ...driver.maestroEnv } }),
        startRecording: (dir) => driver.startRecording(dir),
        ...(driver.beforeRetry ? { beforeRetry: () => driver.beforeRetry?.() ?? Promise.resolve() } : {}),
        ...(driver.beforeAttempt ? { beforeAttempt: () => driver.beforeAttempt?.() ?? Promise.resolve() } : {}),
        timeoutMs: flowTimeoutMs(platform),
        ...(extraArgs.length > 0 ? { extraArgs } : {}),
      };
    };
    /** Runs a flow inside its device setup; the setup is reset even when the flow fails. */
    const runWithSetup = async (flow: string, deps: FlowRunnerDeps): Promise<FlowOutcome> => {
      const setup = flowDeviceSetup(flow);
      if (!setup) return runFlow(flow, platformDir, deps);
      ctx.log(`[e2e-${platform}] device setup for ${flow}: app-locales=${setup.appLocales?.join(',') ?? ''}\n`);
      if (driver.applyDeviceSetup) await driver.applyDeviceSetup(setup);
      try {
        return await runFlow(flow, platformDir, deps);
      } finally {
        if (driver.resetDeviceSetup) await driver.resetDeviceSetup(setup);
      }
    };
    const writeProgress = () => {
      mkdirSync(platformDir, { recursive: true });
      const done = outcomes.map((o) => ({ flow: o.flow, status: o.status, ...(o.reason ? { reason: o.reason } : {}) }));
      writeFileSync(join(platformDir, PROGRESS_FILE), `${JSON.stringify({ flows: done }, null, 2)}\n`);
    };
    writeProgress();
    for (const [index, flow] of flows.entries()) {
      outcomes.push(await runWithSetup(flow, flowDeps(index)));
      writeProgress();
    }
    // 005 A-37: a flow whose every attempt failed only because Maestro lost the device gets one more
    // attempt after the other flows, once the device has recovered. Its steps must still pass.
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status !== 'fail' || !outcome.deviceLost) continue;
      if (driver.beforeRetry) await driver.beforeRetry();
      const flow = flows[index] ?? '';
      const deferred = await runWithSetup(flow, { ...flowDeps(index), firstAttempt: outcome.attempts + 1, attempts: 1 });
      const timings = [...outcome.timings, ...deferred.timings];
      outcomes[index] =
        deferred.status === 'fail'
          ? { ...deferred, timings }
          : { ...deferred, status: 'flaky', reason: `${deferred.flow}.yaml passed on a deferred retry ${deferred.attempts} after the device was lost`, timings };
      writeProgress();
    }
    const name = options.dirName ?? platform;
    // 010 R-5, contracts/flow-timings.md: per-attempt timings, inside the existing verify artifact.
    const timings: TimingsFile = { platform, limitMs: flowTimeoutMs(platform), flows: outcomes.map((o) => ({ flow: o.flow, attempts: o.timings })) };
    mkdirSync(platformDir, { recursive: true });
    writeFileSync(join(platformDir, TIMINGS_FILE), `${JSON.stringify(timings, null, 2)}
`);
    for (const o of outcomes) ctx.log(`[e2e-${name}] ${o.flow}: ${o.status}${o.reason ? ` (${o.reason})` : ''}, ${o.attempts} attempt(s)\n`);
    const combined = combineFlows(outcomes);
    return {
      status: combined.status,
      attempts: combined.attempts,
      ...(combined.reason ? { reason: combined.reason } : {}),
      details: [ctx.rel(combined.dir ?? platformDir)],
    };
  };
}

/** The iOS lane: only the flows tagged `ios`, which fit the slow macOS runners (010 A-52). */
export function createIosE2eCheck(makeDriver: (ctx: CheckContext) => E2eDriver): CheckRunner {
  return createE2eCheck('ios', makeDriver, { tag: TAG_IOS, order: iosFlowOrder });
}

/** The 16 KB lane: smoke and every other flow tagged 16kb, on a 16 KB-page emulator. */
export function createE2e16kbCheck(makeDriver: (ctx: CheckContext) => E2eDriver): CheckRunner {
  return createE2eCheck('android', makeDriver, { tag: TAG_16KB, dirName: 'android-16kb', pageSize: PAGE_SIZE_16KB, ciJob: 'android-16kb' });
}
