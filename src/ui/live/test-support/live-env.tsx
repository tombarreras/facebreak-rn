// Test support for the live screen's Jest tests: a frame source driven by the test, a fake
// detector, a fake model and an injectable permission (Principle III). Not imported by the app.
import type { CameraSet, Frame, FrameSource, FrameSourceError, FrameSourceState, Lens, PlatformPermission, Rect, Scores } from '@facebreak/core';
import { AGE_MODEL5_LABELS, CATALOGUE, CONSTANT_FREE, CONSTANT_SETTINGS, EN, FrameSourceFailure, premiumEntitlements } from '@facebreak/core';
import { act } from '@testing-library/react-native';
import { View } from 'react-native';

import { TestDiagnostics } from '../../../testing/test-diagnostics';
import type { LiveEnvironment } from '../use-live-session';

export const FRAME_W = 100;
export const FRAME_H = 80;
export const FACE: Rect = { left: 40, top: 20, right: 60, bottom: 45 };

/** AgeModel5 scores with all weight on one age: "Apparent age: <age>". */
export function ageScores(age: string): Scores {
  return Object.fromEntries(AGE_MODEL5_LABELS.map((label) => [label, label === age ? 0.9 : 0.1 / 100]));
}

/** A frame source driven by the test. */
export class TestSource implements FrameSource {
  state: FrameSourceState = 'idle';
  private frameListeners = new Set<(f: Frame) => void>();
  private errorListeners = new Set<(e: FrameSourceError) => void>();
  private sequence = 0;
  constructor(
    readonly id: string,
    readonly lens: Lens,
    private readonly startError?: FrameSourceError,
  ) {}
  start() {
    if (this.startError) {
      this.state = 'failed';
      for (const l of this.errorListeners) l(this.startError);
      return Promise.reject(new FrameSourceFailure(this.startError));
    }
    this.state = 'running';
    return Promise.resolve();
  }
  stop() {
    if (this.state !== 'failed') this.state = 'stopped';
    return Promise.resolve();
  }
  subscribe(listener: (f: Frame) => void) {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }
  onError(listener: (e: FrameSourceError) => void) {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }
  fail(error: FrameSourceError) {
    this.state = 'failed';
    for (const l of this.errorListeners) l(error);
  }
  emit(timestampMs: number) {
    const frame: Frame = { width: FRAME_W, height: FRAME_H, data: new Uint8Array(FRAME_W * FRAME_H * 4), sequence: this.sequence++, timestampMs, sourceId: this.id };
    for (const l of this.frameListeners) l(frame);
  }
}

export interface FakePermissionControl {
  status: PlatformPermission;
  /** What the next prompt answers. */
  answer: 'grant' | 'deny' | 'deny-permanently';
  requests: number;
  settingsOpened: number;
}

export interface LiveTestHarness {
  readonly env: LiveEnvironment;
  readonly sources: TestSource[];
  readonly detect: jest.Mock<Promise<Rect[]>, [Frame]>;
  readonly run: jest.Mock<Promise<Scores>, [Uint8Array]>;
  readonly loadModel: jest.Mock;
  readonly permission: FakePermissionControl;
  readonly openPremium: jest.Mock;
  latest(): TestSource;
}

export function liveHarness(overrides: Partial<LiveEnvironment> & { cameras?: CameraSet; permission?: Partial<FakePermissionControl>; startError?: FrameSourceError; previouslyRefused?: boolean } = {}): LiveTestHarness {
  const sources: TestSource[] = [];
  const detect = jest.fn<Promise<Rect[]>, [Frame]>(() => Promise.resolve([FACE]));
  const run = jest.fn<Promise<Scores>, [Uint8Array]>(() => Promise.resolve(ageScores('8')));
  const loadModel = jest.fn(() => Promise.resolve({ run }));
  const permission: FakePermissionControl = { status: 'authorized', answer: 'grant', requests: 0, settingsOpened: 0, ...overrides.permission };
  const openPremium = jest.fn();
  const env: LiveEnvironment = {
    sourceId: 'test-source',
    createSource: (lens) => {
      const source = new TestSource('test-source', lens, overrides.startError);
      sources.push(source);
      return source;
    },
    permissions: {
      ...(overrides.previouslyRefused ? { previouslyRefused: true } : {}),
      status: () => permission.status,
      request: () => {
        permission.requests += 1;
        permission.status = permission.answer === 'grant' ? 'authorized' : permission.answer === 'deny' ? 'not-determined' : 'denied';
        return Promise.resolve(permission.answer === 'grant');
      },
      openSettings: () => {
        permission.settingsOpened += 1;
        return Promise.resolve();
      },
    },
    detectCameras: () => Promise.resolve(overrides.cameras ?? { front: true, back: true }),
    createDetector: () => detect,
    loadModel,
    catalogue: CATALOGUE,
    entitlements: premiumEntitlements(CONSTANT_FREE, CATALOGUE),
    openPremium,
    settings: CONSTANT_SETTINGS,
    messages: EN,
    built: new Set(),
    renderPreview: ({ mirrored }) => <View testID="test-preview" accessibilityHint={mirrored ? 'mirrored' : 'not-mirrored'} />,
    renderDiagnostics: (props) => <TestDiagnostics {...props} />,
    ...overrides,
  };
  return {
    env,
    sources,
    detect,
    run,
    loadModel,
    permission,
    openPremium,
    latest: () => {
      const source = sources.at(-1);
      if (!source) throw new Error('no source was created');
      return source;
    },
  };
}

/** Lets promises (pipeline, permission, model loading) settle inside act(). */
export async function settle(times = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i++) await Promise.resolve();
  });
}

/** Emits a frame and waits until the pipeline has handled it. */
export async function emitFrame(source: TestSource, timestampMs: number): Promise<void> {
  await act(async () => {
    source.emit(timestampMs);
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
}
