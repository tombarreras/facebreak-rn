// Launch arguments of the test and development builds (contracts/test-build-launch.md), read with
// react-native-launch-arguments. The production variant ignores all of them.
import type { AppLocale, AppVariant, CameraSet, EntitlementStatus, FrameSourceConfig } from '@facebreak/core';
import { FrameSourceConfigError, parseFrameSourceConfig } from '@facebreak/core';
import { LaunchArguments } from 'react-native-launch-arguments';

export type GoldenLevel = 'model' | 'pipeline' | 'all';

/** Injected camera permission (002 contracts/test-launch.md, A-19); `real` uses the OS permission. */
export type InjectedPermission = 'real' | 'not-asked' | 'granted' | 'denied' | 'permanently-denied';
/** What the fake system prompt answers. */
export type PermissionAnswerArgument = 'grant' | 'deny' | 'deny-permanently';
/** Injected cameras, or `real` for the device's cameras. */
export type CamerasArgument = 'real' | CameraSet;
export type CatalogueArgument = 'default' | 'test';
/** The entitlement status behind the default catalogue's premium lock (003 contracts/test-launch.md). */
export type EntitlementArgument = EntitlementStatus;

/** The live screen's test-only launch arguments (002 contracts/test-launch.md). */
export interface LiveLaunchOptions {
  readonly cameraPermission: InjectedPermission;
  readonly permissionAnswer: PermissionAnswerArgument;
  readonly cameras: CamerasArgument;
  readonly catalogue: CatalogueArgument;
  /** 003: premium status for the default catalogue; production is always free (research A-7). */
  readonly entitlement: EntitlementArgument;
  /** 003: display locale; production is always en (research A-5). */
  readonly locale: AppLocale;
}

export const PRODUCTION_LIVE_OPTIONS: LiveLaunchOptions = { cameraPermission: 'real', permissionAnswer: 'grant', cameras: 'real', catalogue: 'default', entitlement: 'free', locale: 'en' };

export interface LaunchConfig {
  readonly mode: 'app' | 'golden';
  readonly frameSource: FrameSourceConfig;
  readonly live: LiveLaunchOptions;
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

export const PRODUCTION_LAUNCH_CONFIG: LaunchConfig = { mode: 'app', frameSource: { kind: 'camera' }, live: PRODUCTION_LIVE_OPTIONS };

type RawArgs = Readonly<Record<string, unknown>>;

function text(raw: RawArgs, name: string): string | undefined {
  const value = raw[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  throw new LaunchArgumentsError(name, `expected a string (got ${typeof value})`);
}

function oneOf<T extends string>(raw: RawArgs, name: string, allowed: readonly T[], fallback: T): T {
  const value = text(raw, name);
  if (value === undefined || value === '') return fallback;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new LaunchArgumentsError(name, `expected ${allowed.join(', ')} (got "${value}")`);
  }
  return value as T;
}

const CAMERA_SETS: Readonly<Record<string, CameraSet>> = {
  'front,back': { front: true, back: true },
  front: { front: true, back: false },
  back: { front: false, back: true },
  none: { front: false, back: false },
};

function parseCameras(raw: RawArgs, fake: boolean): CamerasArgument {
  const value = text(raw, 'cameras')?.replace(/\s+/g, '');
  if (value === undefined || value === '') return fake ? { front: true, back: true } : 'real';
  if (value === 'real') return 'real';
  const set = CAMERA_SETS[value];
  if (!set) throw new LaunchArgumentsError('cameras', `expected front,back, front, back or none (got "${value}")`);
  return set;
}

/** The live screen's arguments, with the contract defaults for the fake source and the camera. */
export function parseLiveOptions(raw: RawArgs, fake: boolean): LiveLaunchOptions {
  return {
    cameraPermission: oneOf<InjectedPermission>(raw, 'cameraPermission', ['real', 'not-asked', 'granted', 'denied', 'permanently-denied'], fake ? 'granted' : 'real'),
    permissionAnswer: oneOf<PermissionAnswerArgument>(raw, 'permissionAnswer', ['grant', 'deny', 'deny-permanently'], 'grant'),
    cameras: parseCameras(raw, fake),
    catalogue: oneOf<CatalogueArgument>(raw, 'catalogue', ['default', 'test'], 'default'),
    entitlement: oneOf<EntitlementArgument>(raw, 'entitlement', ['free', 'pending', 'premium'], 'free'),
    locale: oneOf<AppLocale>(raw, 'locale', ['en', 'es'], 'en'),
  };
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

  if (frameSource.kind === 'fake' && frameSource.fixtureId.split(',').some((id) => id.trim() === '')) {
    throw new LaunchArgumentsError('fixture', `a fixture list must not have empty IDs (got "${frameSource.fixtureId}")`);
  }
  const live = parseLiveOptions(raw, frameSource.kind === 'fake');

  if (mode === 'app') return { mode, frameSource, live };

  const level = text(raw, 'goldenLevel') ?? 'all';
  if (level !== 'model' && level !== 'pipeline' && level !== 'all') {
    throw new LaunchArgumentsError('goldenLevel', `expected model, pipeline or all (got "${level}")`);
  }
  const models = text(raw, 'goldenModels')
    ?.split(',')
    .map((m) => m.trim())
    .filter((m) => m !== '');
  return { mode, frameSource, live, golden: { level, ...(models && models.length > 0 ? { models } : {}) } };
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
