import type { Frame } from '@facebreak/core';
import { validateFrameSequence } from '@facebreak/core';

import type { CameraBackend, CameraFrameInput } from './camera-frame-source';
import { CameraFrameSource, cameraFrameToRgba, DEFAULT_MAX_SIZE, MAX_CAMERA_FPS, nextCameraFrameDue, visionCameraBackend } from './camera-frame-source';

// VisionCamera is mocked (research A-2): the real camera never runs in automation.
jest.mock('react-native-vision-camera', () => ({
  VisionCamera: {
    cameraPermissionStatus: 'authorized',
    requestCameraPermission: jest.fn(() => Promise.resolve(true)),
    createDeviceFactory: jest.fn(() => Promise.resolve({ cameraDevices: [{ id: 'back' }] })),
  },
}));

function backend(partial: Partial<CameraBackend> = {}): CameraBackend {
  return {
    permissionStatus: () => 'authorized',
    requestPermission: () => Promise.resolve(true),
    hasCamera: () => Promise.resolve(true),
    ...partial,
  };
}

function bgraFrame(width: number, height: number, bgra: [number, number, number, number]): CameraFrameInput {
  const bytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < bytes.length; i += 4) bytes.set(bgra, i);
  return { width, height, bytesPerRow: width * 4, pixelFormat: 'rgb-bgra-8-bit', getPixelBuffer: () => bytes.buffer };
}

describe('CameraFrameSource', () => {
  it('converts camera frames to RGBA Frames with sourceId camera', async () => {
    let now = 0;
    const source = new CameraFrameSource({ backend: backend(), now: () => now });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    source.pushFrame(bgraFrame(4, 2, [10, 20, 30, 255]));
    now += 1000;
    source.pushFrame(bgraFrame(4, 2, [10, 20, 30, 255]));
    expect(frames).toHaveLength(2);
    expect(frames[0]).toMatchObject({ width: 4, height: 2, sourceId: 'camera', sequence: 0 });
    expect([...(frames[0]?.data.slice(0, 4) ?? [])]).toEqual([30, 20, 10, 255]);
    expect(validateFrameSequence(frames)).toEqual([]);
    expect(source.state).toBe('running');
  });

  it('caps the rate at MAX_CAMERA_FPS = 30, even when asked for more (002 A-13, A-41)', async () => {
    expect(MAX_CAMERA_FPS).toBe(30);
    let now = 0;
    const source = new CameraFrameSource({ backend: backend(), fps: 60, now: () => now });
    expect(source.fps).toBe(30);
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    // 4 s of a 120 fps camera: 30 a second on average; the schedule's quarter-interval tolerance
    // can admit one extra frame at the end of the run, never more (A-41).
    for (let i = 0; i < 480; i++) {
      source.pushFrame(bgraFrame(2, 2, [0, 0, 0, 255]));
      now += 1000 / 120;
    }
    expect(frames.length).toBeLessThanOrEqual(30 * 4 + 1);
    expect(frames.length).toBeGreaterThanOrEqual(30 * 4 - 1);
  });

  it('defaults to 30 fps (A-41)', () => {
    expect(new CameraFrameSource({ backend: backend() }).fps).toBe(30);
  });

  // A-41: a camera at exactly the requested rate, read with a millisecond clock, loses no frame.
  it('keeps every frame of a 30 fps camera whose clock rounds to whole milliseconds', async () => {
    let now = 0;
    const source = new CameraFrameSource({ backend: backend(), fps: 30, now: () => now });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    for (let i = 0; i < 90; i++) {
      now = Math.round((i * 1000) / 30);
      source.pushFrame(bgraFrame(1, 1, [0, 0, 0, 255]));
    }
    expect(frames).toHaveLength(90);
  });

  it('nextCameraFrameDue keeps a schedule and allows a quarter interval of jitter', () => {
    expect(nextCameraFrameDue(Number.NEGATIVE_INFINITY, 0, 100)).toBe(75);
    expect(nextCameraFrameDue(75, 74, 100)).toBe(-1);
    expect(nextCameraFrameDue(75, 99, 100)).toBe(175);
    expect(nextCameraFrameDue(75, 300, 100)).toBe(375);
  });

  it('downscales large frames to the maximum size', () => {
    const out = cameraFrameToRgba(bgraFrame(1280, 720, [1, 2, 3, 255]), 360);
    expect(out.width).toBe(360);
    expect(out.height).toBe(203);
    expect(out.data.length).toBe(360 * 203 * 4);
  });

  it('emits frames whose longest side is 480 by default (002 A-12)', async () => {
    expect(DEFAULT_MAX_SIZE).toBe(480);
    const source = new CameraFrameSource({ backend: backend() });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    source.pushFrame(bgraFrame(640, 480, [1, 2, 3, 255]));
    expect(frames[0]).toMatchObject({ width: 480, height: 360 });
  });

  it('un-mirrors a mirrored buffer when asked', () => {
    const rgba = new Uint8Array([1, 1, 1, 255, 2, 2, 2, 255]);
    const input = { width: 2, height: 1, bytesPerRow: 8, pixelFormat: 'rgb-rgba-8-bit', getPixelBuffer: () => rgba.buffer };
    expect([...cameraFrameToRgba(input, 10, true).data]).toEqual([2, 2, 2, 255, 1, 1, 1, 255]);
    expect([...cameraFrameToRgba(input, 10, false).data]).toEqual([1, 1, 1, 255, 2, 2, 2, 255]);
  });

  // A-41: the frame thread already throttled these frames; a second check on the JS thread would
  // drop frames that JS scheduling delivered close together.
  it('pushRgba emits every frame the frame thread passes, stamped with its capture time', async () => {
    let now = 0;
    const source = new CameraFrameSource({ backend: backend(), now: () => now });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    const pixels = { width: 1, height: 1, data: new Uint8Array([1, 2, 3, 255]) };
    now = 100;
    source.pushRgba(pixels, 30);
    now = 101;
    source.pushRgba(pixels, 63);
    source.pushRgba(pixels);
    expect(frames.map((f) => f.timestampMs)).toEqual([30, 63, 101]);
    await source.stop();
    expect(source.pushRgba(pixels, 200)).toBeUndefined();
  });

  it('fail() reports a device error as camera-unavailable', async () => {
    const source = new CameraFrameSource({ backend: backend() });
    const errors: unknown[] = [];
    source.onError((e) => errors.push(e));
    await source.start();
    source.fail('camera in use');
    expect(errors).toEqual([{ code: 'camera-unavailable', message: 'camera in use' }]);
    expect(source.state).toBe('failed');
  });

  it('reads RGBA and RGB pixel formats and rejects YUV', () => {
    const rgba = new Uint8Array([9, 8, 7, 255]);
    expect([...cameraFrameToRgba({ width: 1, height: 1, bytesPerRow: 4, pixelFormat: 'rgb-rgba-8-bit', getPixelBuffer: () => rgba.buffer }, 10).data]).toEqual([9, 8, 7, 255]);
    const rgb = new Uint8Array([4, 5, 6]);
    expect([...cameraFrameToRgba({ width: 1, height: 1, bytesPerRow: 3, pixelFormat: 'rgb-rgb-8-bit', getPixelBuffer: () => rgb.buffer }, 10).data]).toEqual([4, 5, 6, 255]);
    expect(() =>
      cameraFrameToRgba({ width: 1, height: 1, bytesPerRow: 1, pixelFormat: 'yuv-420-8-bit-full', getPixelBuffer: () => rgb.buffer }, 10),
    ).toThrow(/pixel format/);
  });

  it('fails with permission-denied when the permission is denied', async () => {
    const source = new CameraFrameSource({ backend: backend({ permissionStatus: () => 'denied' }) });
    await expect(source.start()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(source.state).toBe('failed');
  });

  // 002 research §3: the screen owns the prompt (FR-001, FR-002); start() never asks.
  it.each(['not-determined', 'restricted'] as const)('never asks for the permission and fails with permission-denied when %s', async (status) => {
    const requestPermission = jest.fn(() => Promise.resolve(true));
    const source = new CameraFrameSource({ backend: backend({ permissionStatus: () => status, requestPermission }) });
    await expect(source.start()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('fails with camera-unavailable when there is no device', async () => {
    const source = new CameraFrameSource({ backend: backend({ hasCamera: () => Promise.resolve(false) }) });
    await expect(source.start()).rejects.toMatchObject({ code: 'camera-unavailable' });
  });

  it('ignores frames before start and after stop', async () => {
    const source = new CameraFrameSource({ backend: backend() });
    expect(source.pushFrame(bgraFrame(1, 1, [0, 0, 0, 255]))).toBeUndefined();
    await source.start();
    await source.stop();
    expect(source.pushFrame(bgraFrame(1, 1, [0, 0, 0, 255]))).toBeUndefined();
    expect(source.state).toBe('stopped');
  });

  it('reads the permission and devices from VisionCamera by default', async () => {
    expect(visionCameraBackend.permissionStatus()).toBe('authorized');
    await expect(visionCameraBackend.hasCamera()).resolves.toBe(true);
    await expect(visionCameraBackend.requestPermission()).resolves.toBe(true);
  });
});

// The per-pixel conversion this replaced took about 640 ms a frame on the Galaxy A54 (research A-48);
// the fast one must give exactly the same pixels.
function referenceToRgba(input: CameraFrameInput, maxSize: number, flipHorizontal = false) {
  const [r, g, b, step] =
    input.pixelFormat === 'rgb-rgba-8-bit' ? [0, 1, 2, 4] : input.pixelFormat === 'rgb-bgra-8-bit' ? [2, 1, 0, 4] : [0, 1, 2, 3];
  const source = new Uint8Array(input.getPixelBuffer());
  const scale = Math.min(1, maxSize / Math.max(input.width, input.height));
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(input.height - 1, Math.floor((y * input.height) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(input.width - 1, Math.floor((x * input.width) / width));
      const i = sy * input.bytesPerRow + (flipHorizontal ? input.width - 1 - sx : sx) * step;
      const o = (y * width + x) * 4;
      data[o] = source[i + r] ?? 0;
      data[o + 1] = source[i + g] ?? 0;
      data[o + 2] = source[i + b] ?? 0;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('cameraFrameToRgba matches the per-pixel reference (A-48)', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const cases: [string, number, number, number, number][] = [
    // format, width, height, row padding (bytes), maxSize
    ['rgb-rgba-8-bit', 480, 640, 0, 480],
    ['rgb-bgra-8-bit', 480, 640, 0, 480],
    ['rgb-rgba-8-bit', 360, 480, 0, 480],
    ['rgb-bgra-8-bit', 37, 23, 12, 16],
    ['rgb-rgba-8-bit', 5, 9, 4, 100],
    ['rgb-rgb-8-bit', 33, 17, 3, 20],
    ['rgb-rgb-8-bit', 8, 8, 0, 8],
  ];
  it.each(cases)('%s %dx%d, padding %d, max %d', (pixelFormat, width, height, padding, maxSize) => {
    const step = pixelFormat === 'rgb-rgb-8-bit' ? 3 : 4;
    const bytesPerRow = width * step + padding;
    const bytes = new Uint8Array(bytesPerRow * height).map(() => Math.floor(random() * 256));
    const input = { width, height, bytesPerRow, pixelFormat, getPixelBuffer: () => bytes.buffer };
    for (const flip of [false, true]) {
      const fast = cameraFrameToRgba(input, maxSize, flip);
      const reference = referenceToRgba(input, maxSize, flip);
      expect({ width: fast.width, height: fast.height }).toEqual({ width: reference.width, height: reference.height });
      expect(Buffer.from(fast.data).equals(Buffer.from(reference.data))).toBe(true);
    }
  });
});
