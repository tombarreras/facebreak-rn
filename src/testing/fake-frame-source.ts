// FakeFrameSource: replays fixture frames through the FrameSource interface (contracts/
// frame-source.md; Principle III). Test-only: production builds replace this module with
// src/testing-stub/fake-frame-source.ts (metro.config.js), and the release-guard check fails if
// the sentinel below is ever found in a production bundle (FR-006).
import type { Frame, FrameSource, FrameSourceError, FrameSourceState, RgbaImage } from '@facebreak/core';
import { decodePngToRgba, DEFAULT_FPS, fixtureFrameIndex, FrameSourceController, FrameSourceFailure } from '@facebreak/core';

import { loadFixtureFrames } from './fixture-assets';

/** Sentinel searched for by the release-guard check. Do not remove or rename. */
const SENTINEL = 'FACEBREAK_FAKE_FRAME_SOURCE';

export type FixtureLoader = (fixtureId: string) => Promise<Uint8Array[] | undefined>;

export interface FakeFrameSourceOptions {
  readonly fixtureId: string;
  readonly fps?: number;
  readonly loop?: boolean;
  /** Defaults to the bundled fixture assets. */
  readonly loadFixture?: FixtureLoader;
  readonly now?: () => number;
}

export class FakeFrameSource implements FrameSource {
  readonly id: string;
  readonly kind = SENTINEL;
  private readonly controller: FrameSourceController;
  private readonly fps: number;
  private readonly loop: boolean;
  private readonly loadFixture: FixtureLoader;
  private timer: ReturnType<typeof setInterval> | undefined;
  private frames: RgbaImage[] = [];
  private tick = 0;

  constructor(options: FakeFrameSourceOptions) {
    this.id = options.fixtureId;
    this.fps = options.fps ?? DEFAULT_FPS;
    this.loop = options.loop ?? true;
    this.loadFixture = options.loadFixture ?? loadFixtureFrames;
    this.controller = new FrameSourceController({ sourceId: options.fixtureId, now: options.now ?? (() => Date.now()) });
  }

  get state(): FrameSourceState {
    return this.controller.state;
  }

  subscribe(listener: (frame: Frame) => void): () => void {
    return this.controller.subscribe(listener);
  }

  onError(listener: (error: FrameSourceError) => void): () => void {
    return this.controller.onError(listener);
  }

  async start(): Promise<void> {
    const state = this.controller.state;
    if (state === 'running' || state === 'starting') return;
    if (state === 'failed') throw new FrameSourceFailure(this.controller.error ?? { code: 'camera-unavailable', message: 'failed' });
    this.controller.apply('start');
    this.tick = 0;

    let pngs: Uint8Array[] | undefined;
    try {
      pngs = await this.loadFixture(this.id);
    } catch (error) {
      return this.failWith({ code: 'decode-failed', message: `Could not read fixture ${this.id}: ${String(error)}`, fixtureId: this.id });
    }
    if (!pngs || pngs.length === 0) {
      return this.failWith({
        code: 'fixture-not-found',
        message: `Fixture not found: ${this.id}. It is not bundled into this build.`,
        fixtureId: this.id,
      });
    }
    try {
      this.frames = pngs.map((png) => decodePngToRgba(png));
    } catch (error) {
      return this.failWith({
        code: 'decode-failed',
        message: `Could not decode fixture ${this.id}: ${error instanceof Error ? error.message : String(error)}`,
        fixtureId: this.id,
      });
    }
    if (this.controller.state !== 'starting') return; // stopped while loading
    this.emitNext();
    // emitNext() may have moved the state on (a 1-frame fixture with loop=false is already stopped).
    if (this.state === 'running') {
      this.timer = setInterval(() => this.emitNext(), Math.round(1000 / this.fps));
    }
  }

  stop(): Promise<void> {
    this.clearTimer();
    if (this.controller.state !== 'failed') this.controller.apply('stop');
    return Promise.resolve();
  }

  private emitNext(): void {
    const index = fixtureFrameIndex(this.tick, this.frames.length, this.loop);
    if (index === undefined) {
      this.clearTimer();
      this.controller.apply('end');
      return;
    }
    this.tick += 1;
    const image = this.frames[index];
    if (image) this.controller.emit({ width: image.width, height: image.height, data: image.data.slice() });
    if (!this.loop && this.tick >= this.frames.length) {
      this.clearTimer();
      this.controller.apply('end');
    }
  }

  private failWith(error: FrameSourceError): Promise<never> {
    this.clearTimer();
    const failure = new FrameSourceFailure(error);
    this.controller.fail(failure);
    return Promise.reject(failure);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}

export function createFakeFrameSource(options: FakeFrameSourceOptions): FrameSource {
  return new FakeFrameSource(options);
}
