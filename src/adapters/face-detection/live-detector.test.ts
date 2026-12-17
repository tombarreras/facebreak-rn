import type { Frame } from '@facebreak/core';

import { detectFaces } from '../../../modules/face-detector';
import { createLiveDetector } from './live-detector';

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
});
