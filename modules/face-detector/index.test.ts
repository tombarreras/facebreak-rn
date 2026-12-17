// The real JS wrapper, with the native module mocked (tasks T009).
import { requireNativeModule } from 'expo';

import { detectFaces } from './index';

const mockNativeDetect = jest.fn();
jest.mock('expo', () => ({ requireNativeModule: jest.fn(() => ({ detectFaces: mockNativeDetect })) }));

describe('modules/face-detector detectFaces', () => {
  beforeEach(() => mockNativeDetect.mockReset());

  it('forwards the RGBA buffer, the size and the options to the native module', async () => {
    mockNativeDetect.mockResolvedValue([{ left: 1, top: 2, right: 30, bottom: 40 }]);
    const rgba = new Uint8Array(4 * 3 * 4);
    await expect(detectFaces(rgba, 4, 3, { performanceMode: 'fast', minFaceSize: 0.1 })).resolves.toEqual([{ left: 1, top: 2, right: 30, bottom: 40 }]);
    expect(requireNativeModule).toHaveBeenCalledWith('FaceDetector');
    expect(mockNativeDetect).toHaveBeenCalledWith(rgba, 4, 3, { performanceMode: 'fast', minFaceSize: 0.1 });
  });

  it('maps each native box to a plain Rect', async () => {
    mockNativeDetect.mockResolvedValue([{ left: 1, top: 2, right: 3, bottom: 4, extra: 'x' }]);
    await expect(detectFaces(new Uint8Array(4), 1, 1, { performanceMode: 'accurate', minFaceSize: 0.1 })).resolves.toEqual([{ left: 1, top: 2, right: 3, bottom: 4 }]);
  });

  it('rejects with the native ERR_FACE_DETECTION error', async () => {
    mockNativeDetect.mockRejectedValue(Object.assign(new Error('ML Kit failed'), { code: 'ERR_FACE_DETECTION' }));
    await expect(detectFaces(new Uint8Array(4), 1, 1, { performanceMode: 'fast', minFaceSize: 0.1 })).rejects.toMatchObject({ code: 'ERR_FACE_DETECTION' });
  });

  it('rejects a buffer of the wrong size without calling the native module', async () => {
    await expect(detectFaces(new Uint8Array(3), 1, 1, { performanceMode: 'fast', minFaceSize: 0.1 })).rejects.toThrow(/RGBA bytes/);
    expect(mockNativeDetect).not.toHaveBeenCalled();
  });
});
