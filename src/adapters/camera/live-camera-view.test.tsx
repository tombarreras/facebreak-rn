// The camera view's frame output (002 research §3, A-41): frames are throttled once, on the frame
// thread, and reach the source stamped with their capture time even when JS delivery is late.
// VisionCamera and the worklet runtime are mocked: a real camera never runs in automation.
import type { Frame } from '@facebreak/core';
import { render } from '@testing-library/react-native';

import type { CameraBackend } from './camera-frame-source';
import { CameraFrameSource } from './camera-frame-source';
import { LiveCameraView } from './live-camera-view';

type OnFrame = (frame: unknown) => void;
let onFrame: OnFrame | undefined;
const delivered: (() => void)[] = [];

jest.mock('react-native-vision-camera', () => ({
  Camera: () => null,
  useCameraDevice: () => ({ id: 'back' }),
  useFrameOutput: (options: { onFrame: OnFrame }) => {
    onFrame = options.onFrame;
    return {};
  },
  VisionCamera: {},
}));

jest.mock('react-native-worklets', () => ({
  createSynchronizable: (initial: number) => {
    let value = initial;
    return { getDirty: () => value, setBlocking: (next: number) => (value = next) };
  },
  // Queues the call: the test decides when the JS thread runs it.
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => delivered.push(() => fn(...args)),
}));

const backend: CameraBackend = {
  permissionStatus: () => 'authorized',
  requestPermission: () => Promise.resolve(true),
  hasCamera: () => Promise.resolve(true),
};

function cameraFrame() {
  const bytes = new Uint8Array([1, 2, 3, 255]);
  return { width: 1, height: 1, bytesPerRow: 4, pixelFormat: 'rgb-rgba-8-bit', isMirrored: false, getPixelBuffer: () => bytes.buffer, dispose: jest.fn() };
}

describe('LiveCameraView frame output', () => {
  let nowSpy: jest.SpyInstance<number, []>;
  let wallClock = 1_000_000;

  beforeEach(() => {
    onFrame = undefined;
    delivered.length = 0;
    wallClock = 1_000_000;
    nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => wallClock);
  });
  afterEach(() => nowSpy.mockRestore());

  async function startView() {
    const source = new CameraFrameSource({ backend, fps: 30, now: () => wallClock });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    await render(<LiveCameraView source={source} lens="back" active onError={() => undefined} />);
    if (!onFrame) throw new Error('no frame output');
    return { frames, onFrame };
  }

  it('delivers every frame of a 30 fps camera even when the JS thread runs them late and bunched (A-41)', async () => {
    const { frames, onFrame: frame } = await startView();
    const captured: number[] = [];
    for (let i = 0; i < 60; i++) {
      wallClock = 1_000_000 + Math.round((i * 1000) / 30);
      captured.push(wallClock);
      const f = cameraFrame();
      frame(f);
      expect(f.dispose).toHaveBeenCalled();
      // The JS thread is busy: frames arrive in bursts of three, 1 ms apart, well after capture.
      if (i % 3 === 2) {
        for (const run of delivered.splice(0)) {
          wallClock += 1;
          run();
        }
      }
    }
    expect(frames).toHaveLength(60);
    // Stamped with the capture time, not the late arrival time.
    expect(frames.map((f) => f.timestampMs)).toEqual(captured);
  });

  it('thins a faster camera to the source rate on the frame thread', async () => {
    const { frames, onFrame: frame } = await startView();
    for (let i = 0; i < 120; i++) {
      wallClock = 1_000_000 + Math.round((i * 1000) / 60);
      frame(cameraFrame());
    }
    for (const run of delivered.splice(0)) run();
    expect(frames.length).toBeGreaterThanOrEqual(59);
    expect(frames.length).toBeLessThanOrEqual(61);
  });
});
