// Production replacement for src/testing/fake-frame-source.ts (metro.config.js, research §3 and
// A-34). Same exports; every one throws. It must never contain the fake source's sentinel string.
import type { FrameSource, Lens } from '@facebreak/core';

const MESSAGE = 'The fake frame source is not available in production builds.';

export type FixtureLoader = (fixtureId: string) => Promise<Uint8Array[] | undefined>;

export interface FixtureFrameRef {
  readonly fixtureId: string;
  readonly frameIndex: number;
}

export function fixtureIdList(_fixture: string): string[] {
  throw new Error(MESSAGE);
}

export interface FakeFrameSourceOptions {
  readonly fixtureId: string;
  readonly fps?: number;
  readonly loop?: boolean;
  readonly lens?: Lens;
  readonly loadFixture?: FixtureLoader;
  readonly now?: () => number;
}

export class FakeFrameSource {
  constructor(_options?: FakeFrameSourceOptions) {
    throw new Error(MESSAGE);
  }
}

export function createFakeFrameSource(_options?: FakeFrameSourceOptions): FrameSource {
  throw new Error(MESSAGE);
}
