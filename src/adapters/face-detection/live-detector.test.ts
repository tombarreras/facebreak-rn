import type { Frame } from '@facebreak/core';

import { detectFaces } from '../../../modules/face-detector';
import { createLiveDetector, DETECT_MAX_SIZE, downscaleRgba } from './live-detector';

// Resolved to modules/face-detector/__mocks__ by the app project's moduleNameMapper (tasks T003).
const mockDetect = detectFaces as jest.MockedFunction<typeof detectFaces>;

const frame: Frame = { width: 2, height: 1, data: new Uint8Array(8), sequence: 0, timestampMs: 0, sourceId: 'test' };

describe('createLiveDetector', () => {
  beforeEach(() => mockDetect.mockReset());

  it('passes the frame bytes, size, performance mode and the 0.1 minimum face size', async () => {
    mockDetect.mockResolvedValue([{ left: 0, top: 0, right: 1, bottom: 1 }]);
    await expect(createLiveDetector('fast')(frame)).resolves.toEqual([{ left: 0, top: 0, right: 1, bottom: 1 }]);
    expect(mockDetect).toHaveBeenCalledWith(frame.data, 2, 1, { performanceMode: 'fast', minFaceSize: 0.1 });
    await createLiveDetector('accurate')(frame);
    expect(mockDetect).toHaveBeenLastCalledWith(frame.data, 2, 1, { performanceMode: 'accurate', minFaceSize: 0.1 });
  });

  it('rejects when the native module rejects with ERR_FACE_DETECTION', async () => {
    mockDetect.mockRejectedValue(Object.assign(new Error('ML Kit failed'), { code: 'ERR_FACE_DETECTION' }));
    await expect(createLiveDetector('fast')(frame)).rejects.toMatchObject({ code: 'ERR_FACE_DETECTION' });
  });

  it('detects on a copy no larger than 320 px and scales the boxes back to the frame', async () => {
    const big: Frame = { width: 480, height: 640, data: new Uint8Array(480 * 640 * 4), sequence: 0, timestampMs: 0, sourceId: 'test' };
    mockDetect.mockResolvedValue([{ left: 30, top: 40, right: 120, bottom: 160 }]);
    await expect(createLiveDetector('fast')(big)).resolves.toEqual([{ left: 60, top: 80, right: 240, bottom: 320 }]);
    const [data, width, height] = mockDetect.mock.calls[0] ?? [];
    expect([width, height]).toEqual([240, DETECT_MAX_SIZE]);
    expect(data?.length).toBe(240 * 320 * 4);
  });
});

function rgbaOf(width: number, height: number, offset = 0): Uint8Array {
  const buffer = new Uint8Array(width * height * 4 + offset);
  for (let i = 0; i < width * height; i += 1) buffer.set([i & 0xff, (i >> 8) & 0xff, 7, 255], offset + i * 4);
  return buffer.subarray(offset);
}

describe('downscaleRgba', () => {
  it('returns a frame that already fits unchanged', () => {
    const image = { width: 240, height: 320, data: rgbaOf(240, 320) };
    expect(downscaleRgba(image, 320)).toBe(image);
  });

  it('keeps the aspect ratio and samples the nearest source pixel', () => {
    const data = rgbaOf(6, 4);
    const out = downscaleRgba({ width: 6, height: 4, data }, 3);
    expect([out.width, out.height]).toEqual([3, 2]);
    // Output (x, y) samples source (2x + 1, 2y + 1).
    for (let y = 0; y < 2; y += 1) {
      for (let x = 0; x < 3; x += 1) {
        const from = ((2 * y + 1) * 6 + 2 * x + 1) * 4;
        expect(Array.from(out.data.subarray((y * 3 + x) * 4, (y * 3 + x) * 4 + 4))).toEqual(Array.from(data.subarray(from, from + 4)));
      }
    }
  });

  it('gives the same bytes when the source is not 4-byte aligned', () => {
    const aligned = downscaleRgba({ width: 50, height: 30, data: rgbaOf(50, 30) }, 20);
    const unaligned = downscaleRgba({ width: 50, height: 30, data: rgbaOf(50, 30, 1) }, 20);
    expect([aligned.width, aligned.height]).toEqual([20, 12]);
    expect(Array.from(unaligned.data)).toEqual(Array.from(aligned.data));
  });
});
