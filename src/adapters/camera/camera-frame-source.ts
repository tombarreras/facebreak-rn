// CameraFrameSource: VisionCamera 5 frames -> downscaled RGBA `Frame`s at no more than 5 fps
// (research §4, A-2, A-3). The adapter only moves data: permission and device checks come from
// the VisionCamera factory, and the camera view's frame output calls `pushFrame` for each camera
// frame. It is never run in automation; Jest covers it with VisionCamera mocked.
import type { Frame, FrameSource, FrameSourceError, FrameSourceState } from '@facebreak/core';
import { CAMERA_SOURCE_ID, DEFAULT_FPS, FrameSourceController, FrameSourceFailure } from '@facebreak/core';
import { VisionCamera } from 'react-native-vision-camera';

/** The parts of VisionCamera's CameraFactory this adapter uses. */
export interface CameraBackend {
  readonly permissionStatus: () => 'not-determined' | 'authorized' | 'denied' | 'restricted';
  readonly requestPermission: () => Promise<boolean>;
  readonly hasCamera: () => Promise<boolean>;
}

/** The parts of a VisionCamera Frame this adapter reads. */
export interface CameraFrameInput {
  readonly width: number;
  readonly height: number;
  readonly bytesPerRow: number;
  readonly pixelFormat: string;
  getPixelBuffer(): ArrayBuffer;
}

export const visionCameraBackend: CameraBackend = {
  permissionStatus: () => VisionCamera.cameraPermissionStatus,
  requestPermission: () => VisionCamera.requestCameraPermission(),
  hasCamera: async () => {
    const factory = await VisionCamera.createDeviceFactory();
    return factory.cameraDevices.length > 0;
  },
};

export interface CameraFrameSourceOptions {
  readonly fps?: number;
  /** Longest side of the emitted frames. */
  readonly maxSize?: number;
  readonly backend?: CameraBackend;
  readonly now?: () => number;
}

export const MAX_CAMERA_FPS = 5;
export const DEFAULT_MAX_SIZE = 360;

/** Converts an 8-bit RGB camera buffer to RGBA8, scaled with nearest-neighbour sampling. */
export function cameraFrameToRgba(input: CameraFrameInput, maxSize: number): { width: number; height: number; data: Uint8Array } {
  const order: Record<string, [number, number, number, number] | undefined> = {
    'rgb-rgba-8-bit': [0, 1, 2, 4],
    'rgb-bgra-8-bit': [2, 1, 0, 4],
    'rgb-rgb-8-bit': [0, 1, 2, 3],
  };
  const layout = order[input.pixelFormat];
  if (!layout) throw new Error(`unsupported camera pixel format ${input.pixelFormat}; request an RGB frame output`);
  const [r, g, b, step] = layout;
  const source = new Uint8Array(input.getPixelBuffer());
  const scale = Math.min(1, maxSize / Math.max(input.width, input.height));
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(input.height - 1, Math.floor((y * input.height) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(input.width - 1, Math.floor((x * input.width) / width));
      const i = sy * input.bytesPerRow + sx * step;
      const o = (y * width + x) * 4;
      data[o] = source[i + r] ?? 0;
      data[o + 1] = source[i + g] ?? 0;
      data[o + 2] = source[i + b] ?? 0;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

export class CameraFrameSource implements FrameSource {
  readonly id = CAMERA_SOURCE_ID;
  private readonly controller: FrameSourceController;
  private readonly backend: CameraBackend;
  private readonly intervalMs: number;
  private readonly maxSize: number;
  private readonly now: () => number;
  private lastEmit = Number.NEGATIVE_INFINITY;

  constructor(options: CameraFrameSourceOptions = {}) {
    const fps = Math.min(options.fps ?? DEFAULT_FPS, MAX_CAMERA_FPS);
    this.intervalMs = 1000 / fps;
    this.maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
    this.backend = options.backend ?? visionCameraBackend;
    this.now = options.now ?? (() => Date.now());
    this.controller = new FrameSourceController({ sourceId: CAMERA_SOURCE_ID, now: this.now });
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
    let status = this.backend.permissionStatus();
    if (status === 'not-determined') status = (await this.backend.requestPermission()) ? 'authorized' : 'denied';
    if (status !== 'authorized') {
      return this.failWith({ code: 'permission-denied', message: `Camera permission ${status}.` });
    }
    if (!(await this.backend.hasCamera())) {
      return this.failWith({ code: 'camera-unavailable', message: 'No camera device is available.' });
    }
  }

  stop(): Promise<void> {
    if (this.controller.state !== 'failed') this.controller.apply('stop');
    return Promise.resolve();
  }

  /**
   * Called by the camera view for each camera frame. Emits at most one frame per 1/fps seconds;
   * returns the emitted frame, or undefined when the frame was throttled or the source is not
   * running.
   */
  pushFrame(input: CameraFrameInput): Frame | undefined {
    const state = this.controller.state;
    if (state !== 'starting' && state !== 'running') return undefined;
    const now = this.now();
    if (now - this.lastEmit < this.intervalMs) return undefined;
    this.lastEmit = now;
    return this.controller.emit(cameraFrameToRgba(input, this.maxSize));
  }

  private failWith(error: FrameSourceError): Promise<never> {
    const failure = new FrameSourceFailure(error);
    this.controller.fail(failure);
    return Promise.reject(failure);
  }
}
