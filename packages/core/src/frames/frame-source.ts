// The FrameSource contract (contracts/frame-source.md). Platform-free types only.

export interface Frame {
  readonly width: number;
  readonly height: number;
  /** RGBA8, length === width * height * 4. */
  readonly data: Uint8Array;
  /** 0, 1, 2, ... per source. */
  readonly sequence: number;
  /** Monotonic. */
  readonly timestampMs: number;
  /** 'camera' or the fixture ID. */
  readonly sourceId: string;
}

export type FrameSourceState = 'idle' | 'starting' | 'running' | 'stopped' | 'failed';

export type FrameSourceErrorCode = 'fixture-not-found' | 'decode-failed' | 'camera-unavailable' | 'permission-denied';

export interface FrameSourceError {
  readonly code: FrameSourceErrorCode;
  /** Includes the fixture ID for fixture errors. */
  readonly message: string;
  readonly fixtureId?: string;
}

export interface FrameSource {
  readonly id: string;
  readonly state: FrameSourceState;
  /** Resolves when running; rejects with a FrameSourceError. */
  start(): Promise<void>;
  /** Idempotent. */
  stop(): Promise<void>;
  subscribe(listener: (frame: Frame) => void): () => void;
  onError(listener: (error: FrameSourceError) => void): () => void;
}

export type FrameSourceConfig =
  | { readonly kind: 'camera'; readonly fps?: number }
  | { readonly kind: 'fake'; readonly fixtureId: string; readonly fps?: number; readonly loop?: boolean };

export type AppVariant = 'development' | 'test' | 'production';

export const CAMERA_SOURCE_ID = 'camera';

export function isFrameSourceError(value: unknown): value is FrameSourceError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/** A FrameSourceError that is also an Error, for promise rejections and throws. */
export class FrameSourceFailure extends Error implements FrameSourceError {
  readonly code: FrameSourceErrorCode;
  readonly fixtureId?: string;

  constructor(error: FrameSourceError) {
    super(error.message);
    this.name = 'FrameSourceFailure';
    this.code = error.code;
    if (error.fixtureId !== undefined) this.fixtureId = error.fixtureId;
  }
}
