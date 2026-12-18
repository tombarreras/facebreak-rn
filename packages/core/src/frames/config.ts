// FrameSourceConfig parsing and the release rule (data-model.md FrameSourceConfig; FR-006).
import type { AppVariant, FrameSourceConfig } from './frame-source.ts';

export const DEFAULT_FPS = 5;
/**
 * The camera's default rate for the live screen (002 research §3, A-13, A-41): 30 fps puts a frame
 * near every 100 ms classification slot, which SC-002 needs. The fake source keeps DEFAULT_FPS.
 */
export const DEFAULT_CAMERA_FPS = 30;
export const MIN_FPS = 1;
export const MAX_FPS = 30;

export class FrameSourceConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrameSourceConfigError';
  }
}

export type ResolvedFrameSourceConfig =
  | { readonly kind: 'camera'; readonly fps: number }
  | { readonly kind: 'fake'; readonly fixtureId: string; readonly fps: number; readonly loop: boolean };

export interface RawFrameSourceConfig {
  readonly kind?: unknown;
  readonly fixtureId?: unknown;
  readonly fps?: unknown;
  readonly loop?: unknown;
}

function parseFps(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  const fps = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps < MIN_FPS || fps > MAX_FPS) {
    throw new FrameSourceConfigError(`fps must be a number from ${MIN_FPS} to ${MAX_FPS} (got ${JSON.stringify(value)})`);
  }
  return fps;
}

function parseLoop(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new FrameSourceConfigError(`loop must be true or false (got ${JSON.stringify(value)})`);
}

/** Validates a config and fills in the defaults (fps 5 for the fake source, 30 for the camera; loop true). */
export function parseFrameSourceConfig(raw: RawFrameSourceConfig): ResolvedFrameSourceConfig {
  const fps = parseFps(raw.fps, raw.kind === 'camera' ? DEFAULT_CAMERA_FPS : DEFAULT_FPS);
  if (raw.kind === 'camera') return { kind: 'camera', fps };
  if (raw.kind === 'fake') {
    if (typeof raw.fixtureId !== 'string' || raw.fixtureId.trim() === '') {
      throw new FrameSourceConfigError('fixtureId is required when kind is fake');
    }
    return { kind: 'fake', fixtureId: raw.fixtureId, fps, loop: parseLoop(raw.loop) };
  }
  throw new FrameSourceConfigError(`kind must be camera or fake (got ${JSON.stringify(raw.kind)})`);
}

/** Throws when config.kind === 'fake' and variant === 'production' (FR-006). */
export function assertFrameSourceAllowed(config: FrameSourceConfig, variant: AppVariant): void {
  if (config.kind === 'fake' && variant === 'production') {
    throw new FrameSourceConfigError('The fake frame source is not allowed in the production variant (FR-006).');
  }
}
