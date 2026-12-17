// CameraFrameSource: VisionCamera 5 frames -> downscaled RGBA `Frame`s at no more than 15 fps
// (002 research §3, A-12, A-13). The adapter only moves data: the live screen owns the permission
// prompt (FR-001, FR-002), so start() never asks; the camera view's frame output converts each
// camera frame (on the frame thread) and hands the copy to `pushRgba`. It is never run in
// automation; Jest covers it with VisionCamera mocked.
import type { Frame, FrameSource, FrameSourceError, FrameSourceState, Lens } from '@facebreak/core';
import { CAMERA_SOURCE_ID, DEFAULT_CAMERA_FPS, FrameSourceController, FrameSourceFailure } from '@facebreak/core';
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

export interface RgbaPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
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
  /** The camera this source streams from; the camera view selects the device by it. */
  readonly lens?: Lens;
}

/** At most 15 frames a second reach JavaScript (A-13); the pipeline drops frames while busy. */
export const MAX_CAMERA_FPS = 15;
/** Native analysed 480x360 frames (inventory §2, A-12). */
export const DEFAULT_MAX_SIZE = 480;

/**
 * Converts an 8-bit RGB camera buffer to RGBA8, scaled with nearest-neighbour sampling.
 * `flipHorizontal` un-mirrors a buffer the camera mirrored, so frames are always unmirrored.
 * A worklet: it runs on the camera's frame thread.
 */
export function cameraFrameToRgba(input: CameraFrameInput, maxSize: number, flipHorizontal = false): RgbaPixels {
  'worklet';
  let r: number;
  let g: number;
  let b: number;
  let step: number;
  if (input.pixelFormat === 'rgb-rgba-8-bit') [r, g, b, step] = [0, 1, 2, 4];
  else if (input.pixelFormat === 'rgb-bgra-8-bit') [r, g, b, step] = [2, 1, 0, 4];
  else if (input.pixelFormat === 'rgb-rgb-8-bit') [r, g, b, step] = [0, 1, 2, 3];
  else throw new Error(`unsupported camera pixel format ${input.pixelFormat}; request an RGB frame output`);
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

export class CameraFrameSource implements FrameSource {
  readonly id = CAMERA_SOURCE_ID;
  /** Frames per second delivered to JavaScript. */
  readonly fps: number;
  readonly maxSize: number;
  readonly lens: Lens | undefined;
  private readonly controller: FrameSourceController;
  private readonly backend: CameraBackend;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private lastEmit = Number.NEGATIVE_INFINITY;

  constructor(options: CameraFrameSourceOptions = {}) {
    this.fps = Math.min(options.fps ?? DEFAULT_CAMERA_FPS, MAX_CAMERA_FPS);
    this.intervalMs = 1000 / this.fps;
    this.maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
    this.lens = options.lens;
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

  /** Never asks for the permission (the screen does, FR-001): fails with permission-denied unless it is granted. */
  async start(): Promise<void> {
    const state = this.controller.state;
    if (state === 'running' || state === 'starting') return;
    if (state === 'failed') throw new FrameSourceFailure(this.controller.error ?? { code: 'camera-unavailable', message: 'failed' });
    this.controller.apply('start');
    const status = this.backend.permissionStatus();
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

  /** The camera view reports a device error (camera busy, hardware error). */
  fail(message: string): void {
    this.controller.fail({ code: 'camera-unavailable', message });
  }

  /**
   * Called for each camera frame when the conversion runs on JavaScript. Emits at most one frame
   * per 1/fps seconds; returns the emitted frame, or undefined when throttled or not running.
   */
  pushFrame(input: CameraFrameInput): Frame | undefined {
    if (!this.accepts()) return undefined;
    return this.controller.emit(cameraFrameToRgba(input, this.maxSize));
  }

  /** Called with a frame the frame thread already converted (cameraFrameToRgba); same throttle. */
  pushRgba(pixels: RgbaPixels): Frame | undefined {
    if (!this.accepts()) return undefined;
    return this.controller.emit(pixels);
  }

  private accepts(): boolean {
    const state = this.controller.state;
    if (state !== 'starting' && state !== 'running') return false;
    const now = this.now();
    if (now - this.lastEmit < this.intervalMs) return false;
    this.lastEmit = now;
    return true;
  }

  private failWith(error: FrameSourceError): Promise<never> {
    const failure = new FrameSourceFailure(error);
    this.controller.fail(failure);
    return Promise.reject(failure);
  }
}
