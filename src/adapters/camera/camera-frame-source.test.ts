import type { Frame } from '@facebreak/core';
import { validateFrameSequence } from '@facebreak/core';

import type { CameraBackend, CameraFrameInput } from './camera-frame-source';
import { CameraFrameSource, cameraFrameToRgba, visionCameraBackend } from './camera-frame-source';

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

  it('throttles to at most 5 fps, even when asked for more', async () => {
    let now = 0;
    const source = new CameraFrameSource({ backend: backend(), fps: 30, now: () => now });
    const frames: Frame[] = [];
    source.subscribe((f) => frames.push(f));
    await source.start();
    for (let i = 0; i < 60; i++) {
      source.pushFrame(bgraFrame(2, 2, [0, 0, 0, 255]));
      now += 1000 / 60;
    }
    expect(frames.length).toBeLessThanOrEqual(5);
    expect(frames.length).toBeGreaterThanOrEqual(4);
  });

  it('downscales large frames to the maximum size', () => {
    const out = cameraFrameToRgba(bgraFrame(1280, 720, [1, 2, 3, 255]), 360);
    expect(out.width).toBe(360);
    expect(out.height).toBe(203);
    expect(out.data.length).toBe(360 * 203 * 4);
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

  it('asks for the permission when not determined, and fails when refused', async () => {
    const requestPermission = jest.fn(() => Promise.resolve(false));
    const source = new CameraFrameSource({ backend: backend({ permissionStatus: () => 'not-determined', requestPermission }) });
    await expect(source.start()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(requestPermission).toHaveBeenCalled();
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
