// CameraFrameSource: VisionCamera 5 frames -> downscaled RGBA `Frame`s at no more than 30 fps
// (002 research §3, A-12, A-13, A-41). The adapter only moves data: the live screen owns the permission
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

/**
 * At most 30 frames a second reach JavaScript (A-13, A-41): a frame near every 100 ms
 * classification slot (SC-002). The pipeline drops frames while busy.
 */
export const MAX_CAMERA_FPS = 30;
/** Native analysed 480x360 frames (inventory §2, A-12). */
export const DEFAULT_MAX_SIZE = 480;

/**
 * Converts an 8-bit RGB camera buffer to RGBA8, scaled with nearest-neighbour sampling.
 * `flipHorizontal` un-mirrors a buffer the camera mirrored, so frames are always unmirrored.
 * A worklet: it runs on the camera's frame thread, where the worklet runtime interprets JavaScript.
 * Four-byte formats are copied a whole pixel at a time through 32-bit views, with the source column
 * of each output column worked out once per frame: a per-byte loop took about 640 ms for a 480x640
 * frame on the Galaxy A54 and capped the live screen at under 2 results a second (research A-48).
 */
export function cameraFrameToRgba(input: CameraFrameInput, maxSize: number, flipHorizontal = false): RgbaPixels {
  'worklet';
  const format = input.pixelFormat;
  if (format !== 'rgb-rgba-8-bit' && format !== 'rgb-bgra-8-bit' && format !== 'rgb-rgb-8-bit') {
    throw new Error(`unsupported camera pixel format ${format}; request an RGB frame output`);
  }
  const buffer = input.getPixelBuffer();
  const scale = Math.min(1, maxSize / Math.max(input.width, input.height));
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  const step = format === 'rgb-rgb-8-bit' ? 3 : 4;

  // Source column of each output column, already mirrored when asked.
  const columns = new Int32Array(width);
  for (let x = 0; x < width; x++) {
    const sx = Math.min(input.width - 1, Math.floor((x * input.width) / width));
    columns[x] = flipHorizontal ? input.width - 1 - sx : sx;
  }
  const out = new ArrayBuffer(width * height * 4);

  if (step === 4 && input.bytesPerRow % 4 === 0 && buffer.byteLength >= input.bytesPerRow * input.height) {
    const source = new Uint32Array(buffer, 0, (input.bytesPerRow / 4) * input.height);
    const target = new Uint32Array(out);
    const rowWords = input.bytesPerRow / 4;
    const bgra = format === 'rgb-bgra-8-bit';
    let o = 0;
    for (let y = 0; y < height; y++) {
      const base = Math.min(input.height - 1, Math.floor((y * input.height) / height)) * rowWords;
      if (bgra) {
        for (let x = 0; x < width; x++) {
          // Little-endian words: BGRA bytes read as 0xAARRGGBB; swap R and B, force alpha.
          const v = source[base + (columns[x] ?? 0)] ?? 0;
          target[o++] = (v & 0x0000ff00) | ((v >>> 16) & 0xff) | ((v & 0xff) << 16) | 0xff000000;
        }
      } else {
        for (let x = 0; x < width; x++) target[o++] = (source[base + (columns[x] ?? 0)] ?? 0) | 0xff000000;
      }
    }
    return { width, height, data: new Uint8Array(out) };
  }

  // RGB, or a buffer whose rows are not whole 32-bit words: byte by byte.
  const source = new Uint8Array(buffer);
  const data = new Uint8Array(out);
  const [r, g, b] = format === 'rgb-bgra-8-bit' ? [2, 1, 0] : [0, 1, 2];
  let o = 0;
  for (let y = 0; y < height; y++) {
    const base = Math.min(input.height - 1, Math.floor((y * input.height) / height)) * input.bytesPerRow;
    for (let x = 0; x < width; x++) {
      const i = base + (columns[x] ?? 0) * step;
      data[o] = source[i + r] ?? 0;
      data[o + 1] = source[i + g] ?? 0;
      data[o + 2] = source[i + b] ?? 0;
      data[o + 3] = 255;
      o += 4;
    }
  }
  return { width, height, data };
}

/**
 * The frame-rate gate (research A-41): returns the next due time when a frame at `nowMs` passes,
 * or -1 when it is too early. Frames are due every `intervalMs` on a schedule, and a frame up to a
 * quarter interval early still passes, so millisecond clock jitter on a camera running at exactly
 * the requested rate never drops a frame, while a faster camera is thinned to the requested rate.
 * A worklet: the frame thread applies it, so frames are throttled in one place only.
 */
export function nextCameraFrameDue(dueMs: number, nowMs: number, intervalMs: number): number {
  'worklet';
  if (nowMs < dueMs) return -1;
  return Math.max(dueMs + intervalMs, nowMs + intervalMs - intervalMs / 4);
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
  private dueMs = Number.NEGATIVE_INFINITY;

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
   * Called for each camera frame when the conversion runs on JavaScript. Applies the frame-rate gate
   * (nextCameraFrameDue); returns the emitted frame, or undefined when throttled or not running.
   */
  pushFrame(input: CameraFrameInput): Frame | undefined {
    if (!this.isRunning()) return undefined;
    const due = nextCameraFrameDue(this.dueMs, this.now(), this.intervalMs);
    if (due < 0) return undefined;
    this.dueMs = due;
    return this.controller.emit(cameraFrameToRgba(input, this.maxSize));
  }

  /**
   * Called with a frame the frame thread already converted and throttled (live-camera-view.tsx).
   * No second rate check here: JS-thread delivery delays would make frames that the frame thread
   * spaced correctly look too close and drop them (A-41). `capturedAtMs` stamps the frame with its
   * capture time, so the pipeline's throttle sees camera timing, not JS scheduling.
   */
  pushRgba(pixels: RgbaPixels, capturedAtMs?: number): Frame | undefined {
    if (!this.isRunning()) return undefined;
    return this.controller.emit(pixels, capturedAtMs);
  }

  private isRunning(): boolean {
    const state = this.controller.state;
    return state === 'starting' || state === 'running';
  }

  private failWith(error: FrameSourceError): Promise<never> {
    const failure = new FrameSourceFailure(error);
    this.controller.fail(failure);
    return Promise.reject(failure);
  }
}
