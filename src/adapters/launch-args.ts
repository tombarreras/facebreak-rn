// Launch arguments of the test and development builds (contracts/test-build-launch.md), read with
// react-native-launch-arguments. The production variant ignores all of them.
import type { AppVariant, CameraSet, EntitlementStatus, FakeStoreScript, FrameSourceConfig, Viewport } from '@facebreak/core';
import { FakeStoreScriptError, FrameSourceConfigError, ImageScriptError, isLocaleTag, normalizeTag, parseFakeStoreScript, parseFrameSourceConfig, parseImageScript, resolveLocale } from '@facebreak/core';
import { LaunchArguments } from 'react-native-launch-arguments';

import { isPseudoLocaleTag } from '../testing/pseudo-locales';

/** `still` runs the 004 still-orientation step (SC-005 device part) instead of the model goldens. */
export type GoldenLevel = 'model' | 'pipeline' | 'all' | 'still' | 'share';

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
  /**
   * 008 contracts/test-launch.md: the preferred-language list that replaces the device's (a shipped
   * tag, a pseudo tag `en-XA`/`ar-XB`, or an OS-style list `ar-SA,en`); absent → the device list.
   * Production ignores it.
   */
  readonly locale?: readonly string[];
}

export const PRODUCTION_LIVE_OPTIONS: LiveLaunchOptions = { cameraPermission: 'real', permissionAnswer: 'grant', cameras: 'real', catalogue: 'default', entitlement: 'free' };

/** The still screen's test-only launch arguments (004 contracts/test-launch.md § New launch arguments). */
export interface StillLaunchOptions {
  /** `stillLibrary`: the scripted Gallery steps, validated; unset → the real picker. */
  readonly library?: string;
  /** `stillCapture`: the scripted Take Picture steps, validated; unset → the real capture UI. */
  readonly capture?: string;
  /** `stillViewports`: viewport presets for the hidden `still-viewport-<n>` buttons. */
  readonly viewports: readonly Viewport[];
}

/** 005 contracts/test-launch.md § New launch argument: what the recording share target does per tap. */
export type ShareScriptStep = 'complete' | 'cancel' | 'fail' | 'compose-fail';

export const SHARE_SCRIPT_STEPS: readonly ShareScriptStep[] = ['complete', 'cancel', 'fail', 'compose-fail'];

/** 006 contracts/test-launch.md § New launch arguments: which store, and the fake store's script. */
export interface StoreLaunchOptions {
  /** `store`; unset → fake in the test variant, real in development (A-14). */
  readonly kind?: 'fake' | 'real';
  readonly script: FakeStoreScript;
}

/** The arguments that make up `LaunchConfig.store` (the `entitlement` shorthand included, A-15). */
export const STORE_ARGUMENTS = ['store', 'storeOwned', 'storeProduct', 'storePrice', 'storeQuery', 'storePurchase', 'storeRestore', 'storeAck', 'storeRetrySeconds', 'entitlement'] as const;

/** 007 contracts/test-launch.md § New launch arguments: which review service, and the fake's clock seeds. */
export interface ReviewLaunchOptions {
  /** `review`; unset → fake in the test variant, real in development. */
  readonly kind?: 'fake' | 'real';
  /** `reviewFirstLaunchAgoMin` (0–100000): seeds review.firstLaunchAt that many minutes ago. */
  readonly firstLaunchAgoMin?: number;
  /** `reviewAppStartAgoMin` (0–1440): the session started that many minutes ago. */
  readonly appStartAgoMin?: number;
}

export const REVIEW_ARGUMENTS = ['review', 'reviewFirstLaunchAgoMin', 'reviewAppStartAgoMin'] as const;

export interface LaunchConfig {
  readonly mode: 'app' | 'golden';
  readonly frameSource: FrameSourceConfig;
  readonly live: LiveLaunchOptions;
  /** 004: present only when a still argument is set; production never has it. */
  readonly still?: StillLaunchOptions;
  /** 005: `shareScript`, present only when set; production never has it (A-24). */
  readonly shareScript?: readonly ShareScriptStep[];
  /** 006: present only when a store argument is set; production never has it. */
  readonly store?: StoreLaunchOptions;
  /** 007: present only when a review argument is set; production never has it. */
  readonly review?: ReviewLaunchOptions;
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

/** Whether one entry of the `locale` list names a shipped locale (directly or by matching) or a pseudo-locale (test builds; the production stub knows none). */
export function isSupportedLocaleArgument(tag: string): boolean {
  if (isPseudoLocaleTag(tag)) return true;
  if (!/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*$/.test(tag)) return false;
  const normalized = normalizeTag(tag, 'android');
  if (isLocaleTag(normalized)) return true;
  // A tag that only falls back to English must itself be English (`fr-CA` matches fr; `xx` matches nothing).
  return resolveLocale([tag], 'android') !== 'en' || normalized.split('-')[0] === 'en';
}

function localeOption(raw: RawArgs): { readonly locale?: readonly string[] } {
  const value = text(raw, 'locale');
  if (value === undefined || value === '') return {};
  const tags = value.split(',').map((t) => t.trim()).filter((t) => t !== '');
  const unknown = tags.filter((t) => !isSupportedLocaleArgument(t));
  if (tags.length === 0 || unknown.length > 0) {
    throw new LaunchArgumentsError('locale', `expected a shipped locale tag, a test pseudo-locale or a list such as ar-SA,en (got "${value}")`);
  }
  return { locale: tags };
}

/** The live screen's arguments, with the contract defaults for the fake source and the camera. */
export function parseLiveOptions(raw: RawArgs, fake: boolean): LiveLaunchOptions {
  return {
    cameraPermission: oneOf<InjectedPermission>(raw, 'cameraPermission', ['real', 'not-asked', 'granted', 'denied', 'permanently-denied'], fake ? 'granted' : 'real'),
    permissionAnswer: oneOf<PermissionAnswerArgument>(raw, 'permissionAnswer', ['grant', 'deny', 'deny-permanently'], 'grant'),
    cameras: parseCameras(raw, fake),
    catalogue: oneOf<CatalogueArgument>(raw, 'catalogue', ['default', 'test'], 'default'),
    entitlement: oneOf<EntitlementArgument>(raw, 'entitlement', ['free', 'pending', 'premium'], 'free'),
    ...localeOption(raw),
  };
}

function imageScript(raw: RawArgs, name: 'stillLibrary' | 'stillCapture'): string | undefined {
  const value = text(raw, name);
  if (value === undefined) return undefined;
  try {
    parseImageScript(value);
  } catch (error) {
    if (error instanceof ImageScriptError) throw new LaunchArgumentsError(name, error.message);
    throw error;
  }
  return value;
}

function viewportPresets(raw: RawArgs): Viewport[] {
  const value = text(raw, 'stillViewports');
  if (value === undefined || value === '') return [];
  return value.split(';').map((preset, index) => {
    const parts = preset.split(',').map((p) => p.trim());
    const numbers = parts.map((p) => (p === '' ? Number.NaN : Number(p)));
    const [zoom, panX, panY] = numbers;
    if (numbers.length !== 3 || zoom === undefined || panX === undefined || panY === undefined || !numbers.every(Number.isFinite) || !(zoom > 0)) {
      throw new LaunchArgumentsError('stillViewports', `preset ${index + 1} must be "zoom,panX,panY" with a zoom above 0 (got "${preset}")`);
    }
    return { zoom, panX, panY };
  });
}

/** The still screen's arguments, or undefined when none is set. */
export function parseStillOptions(raw: RawArgs): StillLaunchOptions | undefined {
  const library = imageScript(raw, 'stillLibrary');
  const capture = imageScript(raw, 'stillCapture');
  const viewports = viewportPresets(raw);
  if (library === undefined && capture === undefined && viewports.length === 0) return undefined;
  return { ...(library !== undefined ? { library } : {}), ...(capture !== undefined ? { capture } : {}), viewports };
}

/** `shareScript`: comma-separated steps; unset or empty → the real share sheet (A-24). */
export function parseShareScript(raw: RawArgs): ShareScriptStep[] | undefined {
  const value = text(raw, 'shareScript');
  if (value === undefined || value === '') return undefined;
  return value.split(',').map((item) => {
    const step = item.trim();
    if (!(SHARE_SCRIPT_STEPS as readonly string[]).includes(step)) {
      throw new LaunchArgumentsError('shareScript', `expected steps from ${SHARE_SCRIPT_STEPS.join(', ')} (got "${step}" in "${value}")`);
    }
    return step as ShareScriptStep;
  });
}

/** The store arguments, or undefined when none is set (the variant's default store, A-14). */
export function parseStoreOptions(raw: RawArgs): StoreLaunchOptions | undefined {
  const args: Record<string, string | undefined> = {};
  for (const name of STORE_ARGUMENTS) args[name] = text(raw, name);
  if (STORE_ARGUMENTS.every((name) => args[name] === undefined || args[name] === '')) return undefined;
  const kind = oneOf<'fake' | 'real' | ''>(raw, 'store', ['fake', 'real'], '');
  try {
    const script = parseFakeStoreScript(args);
    return { ...(kind !== '' ? { kind } : {}), script };
  } catch (error) {
    if (error instanceof FakeStoreScriptError) throw new LaunchArgumentsError(error.argument, error.message);
    throw error;
  }
}

function minutes(raw: RawArgs, name: string, max: number): number | undefined {
  const value = text(raw, name);
  if (value === undefined || value === '') return undefined;
  if (!/^\d+$/.test(value) || Number(value) > max) throw new LaunchArgumentsError(name, `expected a whole number of minutes from 0 to ${max} (got "${value}")`);
  return Number(value);
}

/** The review arguments, or undefined when none is set (the variant's default review service). */
export function parseReviewOptions(raw: RawArgs): ReviewLaunchOptions | undefined {
  const kind = oneOf<'fake' | 'real' | ''>(raw, 'review', ['fake', 'real'], '');
  const firstLaunchAgoMin = minutes(raw, 'reviewFirstLaunchAgoMin', 100_000);
  const appStartAgoMin = minutes(raw, 'reviewAppStartAgoMin', 1440);
  if (kind === '' && firstLaunchAgoMin === undefined && appStartAgoMin === undefined) return undefined;
  return {
    ...(kind !== '' ? { kind } : {}),
    ...(firstLaunchAgoMin !== undefined ? { firstLaunchAgoMin } : {}),
    ...(appStartAgoMin !== undefined ? { appStartAgoMin } : {}),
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
  const still = parseStillOptions(raw);
  const shareScript = parseShareScript(raw);
  const store = parseStoreOptions(raw);
  const review = parseReviewOptions(raw);

  if (mode === 'app') return { mode, frameSource, live, ...(still ? { still } : {}), ...(shareScript ? { shareScript } : {}), ...(store ? { store } : {}), ...(review ? { review } : {}) };

  const level = text(raw, 'goldenLevel') ?? 'all';
  if (level !== 'model' && level !== 'pipeline' && level !== 'all' && level !== 'still' && level !== 'share') {
    throw new LaunchArgumentsError('goldenLevel', `expected model, pipeline, all, still or share (got "${level}")`);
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
