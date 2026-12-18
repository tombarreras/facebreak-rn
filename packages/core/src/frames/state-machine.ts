// FrameSource state machine (data-model.md, FrameSource) and a small controller that frame
// source implementations share: state, listeners, sequence numbers and timestamps.
import type { Frame, FrameSourceError, FrameSourceState } from './frame-source.ts';

export type FrameSourceEvent = 'start' | 'first-frame' | 'stop' | 'error' | 'end';

/**
 * idle --start--> starting --first-frame--> running --stop/end--> stopped
 * starting/running --error--> failed (terminal)
 * start while running is a no-op; stop is idempotent; a stopped source may start again.
 */
export function nextState(state: FrameSourceState, event: FrameSourceEvent): FrameSourceState {
  if (state === 'failed') return 'failed';
  switch (event) {
    case 'start':
      return state === 'idle' || state === 'stopped' ? 'starting' : state;
    case 'first-frame':
      return state === 'starting' ? 'running' : state;
    case 'stop':
      return 'stopped';
    case 'end':
      return state === 'running' || state === 'starting' ? 'stopped' : state;
    case 'error':
      return 'failed';
  }
}

/**
 * The index of the fixture frame to emit on `tick` (0-based), or undefined when a non-looping
 * sequence has ended.
 */
export function fixtureFrameIndex(tick: number, frameCount: number, loop: boolean): number | undefined {
  if (frameCount <= 0 || tick < 0) return undefined;
  if (loop) return tick % frameCount;
  return tick < frameCount ? tick : undefined;
}

export interface FrameSourceControllerOptions {
  readonly sourceId: string;
  /** Monotonic clock in milliseconds. */
  readonly now: () => number;
}

/** Shared bookkeeping for FrameSource implementations. */
export class FrameSourceController {
  private currentState: FrameSourceState = 'idle';
  private sequence = 0;
  private lastTimestamp = Number.NEGATIVE_INFINITY;
  private readonly frameListeners = new Set<(frame: Frame) => void>();
  private readonly errorListeners = new Set<(error: FrameSourceError) => void>();
  private failure: FrameSourceError | undefined;
  readonly sourceId: string;
  private readonly now: () => number;

  constructor(options: FrameSourceControllerOptions) {
    this.sourceId = options.sourceId;
    this.now = options.now;
  }

  get state(): FrameSourceState {
    return this.currentState;
  }

  get error(): FrameSourceError | undefined {
    return this.failure;
  }

  /** Applies an event and returns the new state. */
  apply(event: FrameSourceEvent): FrameSourceState {
    this.currentState = nextState(this.currentState, event);
    return this.currentState;
  }

  subscribe(listener: (frame: Frame) => void): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onError(listener: (error: FrameSourceError) => void): () => void {
    this.errorListeners.add(listener);
    if (this.failure) listener(this.failure);
    return () => this.errorListeners.delete(listener);
  }

  /**
   * Emits one RGBA frame with the next sequence number. Ignored unless the source is starting or
   * running; the first frame moves `starting` to `running`. `capturedAtMs` (same clock as `now`)
   * stamps the frame with its capture time instead of the time it reached JavaScript; timestamps
   * stay monotonic either way.
   */
  emit(pixels: { readonly width: number; readonly height: number; readonly data: Uint8Array }, capturedAtMs?: number): Frame | undefined {
    if (this.currentState !== 'starting' && this.currentState !== 'running') return undefined;
    this.apply('first-frame');
    const timestampMs = Math.max(capturedAtMs ?? this.now(), this.lastTimestamp);
    this.lastTimestamp = timestampMs;
    const frame: Frame = {
      width: pixels.width,
      height: pixels.height,
      data: pixels.data,
      sequence: this.sequence,
      timestampMs,
      sourceId: this.sourceId,
    };
    this.sequence += 1;
    for (const listener of [...this.frameListeners]) listener(frame);
    return frame;
  }

  /** Moves to `failed` (terminal) and notifies the error listeners once. */
  fail(error: FrameSourceError): void {
    if (this.currentState === 'failed') return;
    this.apply('error');
    this.failure = error;
    for (const listener of [...this.errorListeners]) listener(error);
  }
}
