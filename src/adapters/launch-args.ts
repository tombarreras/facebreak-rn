// Launch arguments of the test and development builds (contracts/test-build-launch.md), read with
// react-native-launch-arguments. The production variant ignores all of them.
import type { AppVariant, FrameSourceConfig } from '@facebreak/core';
import { FrameSourceConfigError, parseFrameSourceConfig } from '@facebreak/core';
import { LaunchArguments } from 'react-native-launch-arguments';

export type GoldenLevel = 'model' | 'pipeline' | 'all';

export interface LaunchConfig {
  readonly mode: 'app' | 'golden';
  readonly frameSource: FrameSourceConfig;
  /** Set when mode is golden. */
  readonly golden?: { readonly level: GoldenLevel; readonly models?: readonly string[] };
}

export class LaunchArgumentsError extends Error {
  readonly argument: string;
  constructor(argument: string, message: string) {
    super(`Invalid launch argument ${argument}: ${message}`);
    this.name = 'LaunchArgumentsError';
    this.argument = argument;
  }
}

export const PRODUCTION_LAUNCH_CONFIG: LaunchConfig = { mode: 'app', frameSource: { kind: 'camera' } };

type RawArgs = Readonly<Record<string, unknown>>;

function text(raw: RawArgs, name: string): string | undefined {
  const value = raw[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  throw new LaunchArgumentsError(name, `expected a string (got ${typeof value})`);
}

/** Parses raw launch arguments into a typed configuration, with the contract defaults. */
export function parseLaunchArgs(raw: RawArgs, variant: AppVariant): LaunchConfig {
  if (variant === 'production') return PRODUCTION_LAUNCH_CONFIG;

  const mode = text(raw, 'mode') ?? 'app';
  if (mode !== 'app' && mode !== 'golden') throw new LaunchArgumentsError('mode', `expected app or golden (got "${mode}")`);

  const kind = text(raw, 'frameSource') ?? 'camera';
  if (kind !== 'camera' && kind !== 'fake') {
    throw new LaunchArgumentsError('frameSource', `expected camera or fake (got "${kind}")`);
  }
  let frameSource: FrameSourceConfig;
  try {
    frameSource = parseFrameSourceConfig({ kind, fixtureId: text(raw, 'fixture'), fps: text(raw, 'fps'), loop: text(raw, 'loop') });
  } catch (error) {
    if (error instanceof FrameSourceConfigError) {
      const argument = /fixtureId/.test(error.message) ? 'fixture' : /fps/.test(error.message) ? 'fps' : /loop/.test(error.message) ? 'loop' : 'frameSource';
      throw new LaunchArgumentsError(argument, error.message);
    }
    throw error;
  }

  if (mode === 'app') return { mode, frameSource };

  const level = text(raw, 'goldenLevel') ?? 'all';
  if (level !== 'model' && level !== 'pipeline' && level !== 'all') {
    throw new LaunchArgumentsError('goldenLevel', `expected model, pipeline or all (got "${level}")`);
  }
  const models = text(raw, 'goldenModels')
    ?.split(',')
    .map((m) => m.trim())
    .filter((m) => m !== '');
  return { mode, frameSource, golden: { level, ...(models && models.length > 0 ? { models } : {}) } };
}

/** Reads the launch arguments of this process. A missing native module gives no arguments. */
export function readRawLaunchArgs(): RawArgs {
  try {
    return LaunchArguments.value<Record<string, unknown>>();
  } catch {
    return {};
  }
}

export function readLaunchConfig(variant: AppVariant): LaunchConfig {
  return parseLaunchArgs(variant === 'production' ? {} : readRawLaunchArgs(), variant);
}
