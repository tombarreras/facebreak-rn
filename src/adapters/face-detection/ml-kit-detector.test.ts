import FaceDetection from '@react-native-ml-kit/face-detection';

import { detectFaces, detectLargestFace, DETECTOR_OPTIONS } from './ml-kit-detector';

jest.mock('@react-native-ml-kit/face-detection', () => ({ __esModule: true, default: { detect: jest.fn() } }));
const mockDetect = jest.mocked(FaceDetection).detect as jest.Mock;

const face = (left: number, top: number, width: number, height: number) => ({ frame: { left, top, width, height }, rotationX: 0, rotationY: 0, rotationZ: 0 });

describe('ml-kit-detector', () => {
  it('uses the native app options: minFaceSize 0.1, accurate, no landmarks, contours or classification', async () => {
    mockDetect.mockResolvedValue([]);
    await detectLargestFace('file:///x.png');
    expect(mockDetect).toHaveBeenCalledWith('file:///x.png', {
      performanceMode: 'accurate',
      landmarkMode: 'none',
      contourMode: 'none',
      classificationMode: 'none',
      minFaceSize: 0.1,
    });
    expect(DETECTOR_OPTIONS.minFaceSize).toBe(0.1);
  });

  it("returns the largest face's box", async () => {
    mockDetect.mockResolvedValue([face(0, 0, 10, 10), face(20, 30, 100, 120), face(5, 5, 50, 50)]);
    await expect(detectLargestFace('file:///x.png')).resolves.toEqual({ left: 20, top: 30, right: 120, bottom: 150 });
  });

  it('returns null when no face is found', async () => {
    mockDetect.mockResolvedValue([]);
    await expect(detectLargestFace('file:///x.png')).resolves.toBeNull();
  });
});

describe('detectFaces (009 FR-017)', () => {
  it('returns every face as an integer rectangle, in detection order', async () => {
    mockDetect.mockResolvedValue([face(0, 0, 10, 10), face(20.4, 30.6, 100, 120)]);
    await expect(detectFaces('file:///x.png')).resolves.toEqual([
      { left: 0, top: 0, right: 10, bottom: 10 },
      { left: 20, top: 31, right: 120, bottom: 151 },
    ]);
  });

  it('is what detectLargestFace chooses from', async () => {
    mockDetect.mockClear();
    mockDetect.mockResolvedValue([face(5, 5, 50, 50), face(20, 30, 100, 120), face(0, 0, 100, 120)]);
    // The first of two equally large faces, as before.
    await expect(detectLargestFace('file:///x.png')).resolves.toEqual({ left: 20, top: 30, right: 120, bottom: 150 });
    expect(mockDetect).toHaveBeenCalledTimes(1);
  });
});
